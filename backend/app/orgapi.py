"""D69: sign-in (/auth/*) and the organisation (/org/*): corporations, zones, the area -> zone map and users.
Access rules are in auth.POLICY (checked for every request); the handlers below add the corporation / zone checks."""
import json
import re
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from . import audit, auth, autoroute
from .placement import BORDER_M

router = APIRouter()
USERNAME = re.compile(r"^[a-z0-9][a-z0-9._-]{1,39}$")
TITLES = {"head": ["Commissioner", "Deputy Commissioner", "Assistant Commissioner (Revenue)"],
          "zonal": ["Zonal Assistant Commissioner", "Assistant Revenue Officer"],
          "field": ["Bill Collector", "Revenue Inspector"]}
# D72: Field titles by department. The Electrical and Town Planning titles are placeholders: CONFIRM THEM WITH THE
# CORPORATION (as the department names, data/org/departments.json).
FIELD_TITLES = {"revenue": ["Bill Collector", "Revenue Inspector"],
                "electrical": ["Junior Engineer (Electrical)", "Assistant Engineer (Electrical)", "Electrical Inspector"],
                "town_planning": ["Building Inspector", "Town Planning Inspector"]}
DEPARTMENTS = list(FIELD_TITLES)


def _pool(request):
    D = request.app.state.data
    if not D.db_online or D.pool is None:
        raise HTTPException(503, detail="The database is not reachable, so nobody can sign in right now. The areas can "
                                        "still be viewed, read only.")
    return D.pool


# ------------------------------------------------------------------------------------------------ sign-in
class LoginIn(BaseModel):
    username: str = Field(max_length=60)
    password: str = Field(max_length=200)


@router.post("/auth/login", tags=["auth"])
def login(body: LoginIn, request: Request, response: Response):
    """Sign in with user name + password. Sets the session cookie (httpOnly, SameSite=Lax, 8 h). After 5 failed tries for a
    user name (or 20 from one address) within 15 minutes, further tries are refused (429) until the window passes."""
    pool = _pool(request)
    app = request.app
    name = (body.username or "").strip().lower()
    ip = request.client.host if request.client else "?"
    keys = (f"u:{name}", f"ip:{ip}")
    wait = app.state.ratelimit.wait_s(*keys)
    if wait > 0:
        try:
            with pool.connection() as c:
                known = c.execute("select id from users where username = %s", (name,)).fetchone()
            _audit_who(request, pool, known[0] if known else None)
        except Exception:                                    # noqa: BLE001
            pass
        raise HTTPException(429, detail=f"Too many failed sign-ins. Try again in {max(1, round(wait / 60))} minute"
                                        f"{'' if round(wait / 60) <= 1 else 's'}.")
    try:
        with pool.connection() as c:
            row = c.execute("select id, password_hash, active from users where username = %s", (name,)).fetchone()
    except Exception as e:                                   # noqa: BLE001
        app.state.data.mark_offline(e)
        raise HTTPException(503, detail="The database is not reachable, so nobody can sign in right now.") from None
    ok = bool(row) and row[2] and auth.check_password(body.password or "", row[1])
    if not row:
        auth.dummy_check(body.password or "")
    if not ok:
        app.state.ratelimit.fail(*keys)
        _audit_who(request, pool, row[0] if row else None, inactive=bool(row) and not row[2])
        raise HTTPException(401, detail="That user name and password don't match.")
    app.state.ratelimit.reset(f"u:{name}")
    token = app.state.sessions.create(pool, row[0], app.state.org)
    response.set_cookie(auth.COOKIE, token, max_age=auth.SESSION_HOURS * 3600, httponly=True, samesite="lax",
                        secure=request.url.scheme == "https", path="/")
    app.state.org.ensure(pool)
    p = app.state.sessions.lookup(pool, app.state.org, token)
    audit.note(request, who=p)                                # D70
    return {"offline": False, "signed_in": True, "user": p.public(), "can": can(p)}


def _audit_who(request, pool, user_id, inactive=False):
    """D70: a failed / refused sign-in is traced to the account it tried (never the typed text of an unknown name, which
    could be a password typed in the wrong box, and never the password)"""
    if user_id is None:
        audit.note(request, user_name_known=False)
        return
    with pool.connection() as c:
        r = c.execute("select id, username, name, title, role, corporation_id, zone_id, 0 from users where id = %s",
                      (user_id,)).fetchone()
    audit.note(request, who=auth.principal_from(r, request.app.state.org), **({"account": "switched off"} if inactive else {}))


class DemoIn(BaseModel):
    role: str = Field(max_length=10, description="head | zonal | field")


DEMO_VIEW = {"head": "Head office", "zonal": "Zonal office (North)", "field": "Field (North)"}


@router.post("/auth/demo", tags=["auth"])
def demo(body: DemoIn, request: Request, response: Response):
    """D74: "Try the demo" on the landing page: a READ-ONLY session as the demo account of that role, on Ward 29 (Head
    office: Coimbatore; Zonal office and Field: North zone). Every change answers "Demo mode — changes are not saved.";
    nothing the session does is written to the audit log except this one "demo session" row; no Street View photo is
    asked for. 2 hours; at most auth.DEMO_MAX demo sessions per address in 15 minutes."""
    pool = _pool(request)
    app = request.app
    if body.role not in auth.DEMO_ACCOUNTS:
        raise HTTPException(422, "Choose a demo: Head office, Zonal office or Field.")
    key = f"ip:{request.client.host if request.client else '?'}"
    wait = app.state.demolimit.wait_s(key)
    if wait > 0:
        audit.skip(request)
        raise HTTPException(429, detail=f"Too many demo sessions from this address. Try again in {max(1, round(wait / 60))} "
                                        f"minute{'' if round(wait / 60) <= 1 else 's'}.")
    with pool.connection() as c:
        row = c.execute("select id, active, must_change_password from users where username = %s",
                        (auth.DEMO_ACCOUNTS[body.role],)).fetchone()
    if not row or not row[1] or row[2]:
        audit.skip(request)
        raise HTTPException(503, "The demo isn't available right now. Try again later.")
    app.state.demolimit.fail(key)
    token = app.state.sessions.create(pool, row[0], app.state.org, demo=True)
    response.set_cookie(auth.COOKIE, token, max_age=auth.DEMO_HOURS * 3600, httponly=True, samesite="lax",
                        secure=request.url.scheme == "https", path="/")
    app.state.org.ensure(pool)
    p = app.state.sessions.lookup(pool, app.state.org, token)
    audit.note(request, who=p, view=DEMO_VIEW[body.role], demo=True)
    return {"offline": False, "signed_in": True, "user": p.public(), "can": can(p), "demo": True}


@router.post("/auth/logout", tags=["auth"])
def logout(request: Request, response: Response):
    token = request.cookies.get(auth.COOKIE)
    if token and request.app.state.data.db_online:
        try:
            auth.current(request)                           # D70: who signs out (read before the session ends)
            request.app.state.sessions.end(request.app.state.data.pool, token)
        except Exception:                                   # noqa: BLE001 - the cookie is cleared either way
            pass
    response.delete_cookie(auth.COOKIE, path="/")
    return {"offline": False, "signed_in": False}


@router.get("/auth/me", tags=["auth"])
def me(request: Request):
    """who is signed in (or that nobody is, or that the database is down: offline, read only) and what they may do"""
    p = auth.current(request)
    if p is None:
        return {"offline": False, "signed_in": False, "user": None, "can": {}}
    if p.role == "offline":
        return {"offline": True, "signed_in": False, "user": None, "can": can(p)}
    return {"offline": False, "signed_in": True, "user": p.public(), "can": can(p),
            "expires_at": p.expires_at, "demo": p.demo}


def can(p):
    """what the app shows; the API enforces the same rules (auth.POLICY)"""
    r = p.role
    return {"explore": r in ("head", "zonal", "offline"), "analyse": r == "head", "approve_jobs": r == "head",
            "jobs": r == "head", "review": r in ("head", "zonal", "field"), "assign": r in ("head", "zonal"),
            # D72: Under the Hood and Trust are Head office pages (and the read-only offline view)
            "hood": r in ("head", "offline"), "trust": r in ("head", "offline"),
            "reports": r in ("head", "zonal", "offline"), "settings": r == "head", "manage_users": r == "head",
            "edit_street_names": r == "head", "field_list": r == "field", "audit": r in ("head", "zonal"),
            # D71: work orders (Field: only its own, and it records visits); the Revenue notice list
            "workorders": r in ("head", "zonal", "field"), "create_workorders": r in ("head", "zonal"),
            "notices": r in ("head", "zonal"),
            # D72: Head office sends work orders to a zone; the zonal office assigns its Field staff
            "route_workorders": r == "head", "assign_workorders": r == "zonal",
            # geo-admin: a zonal office opens Settings for its own Field staff (wards, department); the Platform admin
            # has only its own page (corporations, Add a city)
            "field_staff": r in ("head", "zonal"), "platform": r == "platform",
            # D74: Zonal "Request analysis" (its zone) -> Head office approves / declines, marks done
            "requests": r in ("head", "zonal"), "request_analysis": r == "zonal", "decide_requests": r == "head",
            # D82: the zone scorecard, the property timeline (Field: inside its own app, its own work only), the bell,
            # the default due days per work-order type (Head office edits them)
            "scorecard": r in ("head", "zonal"), "timeline": r in ("head", "zonal"), "timeline_field": r == "field",
            "notifications": r in ("head", "zonal", "field"), "due_days": r == "head",
            # D83: the morning briefing ("Today"), the escalation steps, Settings -> "Connect GIS software"
            "briefing": r in ("head", "zonal"), "escalation": r == "head", "gis": r == "head",
            # D87: Set up a city (the wizard, laptop)
            "setup": r == "head"} | (
            {"settings": True} if r == "zonal" else {})


# ------------------------------------------------------------------------------------------------ organisation
@router.get("/org", tags=["org"])
def org(request: Request):
    """Head office: its corporation, zones and every analysed area with its zone (Settings)"""
    p = auth.need_principal(request)
    pool = _pool(request)
    o = request.app.state.org
    o.load(pool)
    zones = sorted((z for z in o.zones.values() if z["corporation_id"] == p.corporation_id), key=lambda z: (z["ord"], z["name"]))
    res, _ = request.app.state.data.read(lambda s: [(x, s.bundle(x)) for x in s.slugs()])
    with pool.connection() as c:                       # geo-admin: how each area's zone was decided
        rules = {r[0]: {"rule": r[1], "share": r[2]} for r in c.execute("select area_slug, rule, share from area_zones")}
        uses = {z["id"]: _zone_uses(c, z["id"]) for z in zones}        # what keeps a zone from being deleted
    zones = [{**z, "staff": uses[z["id"]]["staff"], "orders": uses[z["id"]]["orders"]} for z in zones]
    areas = []
    for slug, b in res:
        if b is None:
            continue
        z = o.zone_of(slug, b)
        if o.corp_of(z) == p.corporation_id:
            areas.append({"slug": slug, "name": b["name"], "zone_id": z, "listed": slug in o.areas,
                          **rules.get(slug, {"rule": None, "share": None})})
    areas.sort(key=lambda a: a["name"] or "")
    return {"offline": False, "corporation": o.corps.get(p.corporation_id), "zones": zones, "areas": areas}


@router.get("/org/frame", tags=["org"])
def frame(request: Request):
    """D72: where this user's map opens and what it dims. Head office: its corporation's city box (the D53 box: the OSM
    city boundary + 550 m); Zonal office: the extent of its zone's analysed areas (no zone outlines exist yet), or none
    with `empty` = true. Both get the city box for the "Outside <City> Corporation" dimming. Only this user's areas
    are read; nothing of another corporation is sent."""
    p = auth.need_principal(request)
    o = request.app.state.org
    o.ensure(_pool(request))
    city = o.city_of(p.corporation_id)
    from shapely.geometry import mapping
    approx = bool(city) and city.get("outline_kind") == "approximate"
    out = {"offline": False, "role": p.role, "corporation_name": p.corporation_name,
           "city_name": city["name"] if city else None,
           "city_box": ([city["box"][1], city["box"][0], city["box"][3], city["box"][2]] if city else None),   # w, s, e, n
           # geo-admin: the corporation's exact outline (the union of its wards), or the approximate stored square
           "outline": mapping(city["outline"]) if city and city.get("outline") is not None else None,
           "outline_kind": city.get("outline_kind") if city else None,
           "outline_note": "approximate outline" if approx else None,
           "outside_label": (f"Outside {city['name']} Corporation" + (" (approximate outline)" if approx else "")) if city else None}
    res, _ = request.app.state.data.read(lambda s: [(x, s.bundle(x)) for x in s.slugs()])
    mine = [(slug, b) for slug, b in res if b is not None and auth.can_area(request, p, slug)]
    boxes = [b["bbox"] for _, b in mine if b.get("bbox")]
    ext = [min(x[0] for x in boxes), min(x[1] for x in boxes), max(x[2] for x in boxes), max(x[3] for x in boxes)] if boxes else None
    if p.role == "zonal":
        zo = o.zone_outlines.get(p.zone_id)
        if zo is not None:                                # geo-admin: framed on the zone's real outline, the rest dimmed
            w, s_, e, n = zo[0].bounds
            out.update({"kind": "zone", "zone_name": p.zone_name, "box": [w, s_, e, n], "zone_outline": mapping(zo[0]),
                        "outside_label": f"Outside {p.zone_name} zone", "areas": len(mine), "empty": not mine})
        else:                                             # no zone outline (no ward boundaries): its areas, as before
            out.update({"kind": "zone", "zone_name": p.zone_name, "box": ext, "zone_outline": None, "areas": len(mine),
                        "empty": not mine})
    else:
        out.update({"kind": "corporation", "zone_name": None, "box": out["city_box"] or ext, "zone_outline": None,
                    "areas": len(mine), "empty": not mine})
    return out


class ZoneIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)


def _zone_name(name):
    n = " ".join((name or "").split())
    if not n or len(n) > 40:
        raise HTTPException(422, "A zone name has 1 to 40 characters.")
    if n.lower().endswith(" zone"):
        n = n[:-5].strip()                                  # "East zone" -> "East" (the app adds "zone")
    if n.lower() == "unassigned":
        raise HTTPException(422, "“Unassigned” is kept for areas with no zone yet. Choose another name.")
    return n


@router.post("/org/zones", tags=["org"], status_code=201)
def add_zone(body: ZoneIn, request: Request):
    """D74: Head office adds a zone to its corporation (no outline: areas are assigned to it by hand in Settings)"""
    p = auth.need_principal(request)
    pool = _pool(request)
    o = request.app.state.org
    o.load(pool)
    name = _zone_name(body.name)
    if not _zone_key(name):
        raise HTTPException(422, "Type a name for the zone.")
    if sum(ch.isalpha() for ch in name) < 3:
        raise HTTPException(422, "A zone name needs at least 3 letters.")
    mine = [z for z in o.zones.values() if z["corporation_id"] == p.corporation_id]
    same = next((z for z in mine if _zone_key(z["name"]) == _zone_key(name)), None)
    if same:
        raise HTTPException(409, f"There is already a zone called {same['name']}.")
    base =re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_") or "zone"
    zid, k = f"{p.corporation_id}_{base}", 2
    while zid in o.zones:
        zid, k = f"{p.corporation_id}_{base}_{k}", k + 1
    with pool.connection() as c:
        ordv = c.execute("select coalesce(max(ord), 0) + 1 from zones where corporation_id = %s and name <> 'Unassigned'",
                         (p.corporation_id,)).fetchone()[0]
        c.execute("insert into zones (id, corporation_id, name, ord) values (%s, %s, %s, %s)", (zid, p.corporation_id, name, ordv))
    o.load(pool)
    audit.note(request, object_id=zid, zone_name=name)
    return {"offline": False, "id": zid, "name": name}


@router.patch("/org/zones/{zone_id}", tags=["org"])
def rename_zone(zone_id: str, body: ZoneIn, request: Request):
    """D74: Head office renames a zone of its corporation ("Unassigned" keeps its name). Work orders keep their numbers."""
    p = auth.need_principal(request)
    pool = _pool(request)
    o = request.app.state.org
    o.load(pool)
    z = o.zones.get(zone_id)
    if not z or z["corporation_id"] != p.corporation_id:
        raise HTTPException(404, "That zone is not in your corporation.")
    if z["name"] == "Unassigned":
        raise HTTPException(422, "“Unassigned” is kept for areas with no zone yet; it can't be renamed.")
    name = _zone_name(body.name)
    if any(x["name"].lower() == name.lower() and x["id"] != zone_id for x in o.zones.values() if x["corporation_id"] == p.corporation_id):
        raise HTTPException(409, f"There is already a zone called {name}.")
    with pool.connection() as c:
        c.execute("update zones set name = %s where id = %s", (name, zone_id))
    o.load(pool)
    audit.note(request, zone_name=name, from_name=z["name"])
    return {"offline": False, "id": zone_id, "name": name}


def _zone_key(name):
    """a zone name compared ignoring case and the word "zone" ("North Zone" = "north")"""
    return " ".join(re.sub(r"\bzone\b", " ", (name or "").lower()).split())


def _zone_uses(c, zone_id):
    """what still points at a zone: its areas, staff and work orders (analysis requests and owner checks count as orders)"""
    one = lambda sql: c.execute(sql, (zone_id,)).fetchone()[0]
    return {"areas": one("select count(*) from area_zones where zone_id = %s"),
            "staff": one("select count(*) from users where zone_id = %s"),
            "orders": one("select count(*) from work_orders where zone_id = %s")
                      + one("select count(*) from analysis_requests where zone_id = %s")
                      + one("select count(*) from owner_checks where zone_id = %s")}


@router.delete("/org/zones/{zone_id}", tags=["org"])
def delete_zone(zone_id: str, request: Request):
    """Head office deletes a zone of its corporation that has no areas, no staff and no work orders ("Unassigned" never)"""
    p = auth.need_principal(request)
    pool = _pool(request)
    o = request.app.state.org
    o.load(pool)
    z = o.zones.get(zone_id)
    if not z or z["corporation_id"] != p.corporation_id:
        raise HTTPException(404, "That zone is not in your corporation.")
    if z["name"] == "Unassigned":
        raise HTTPException(422, "“Unassigned” is kept for areas with no zone yet; it can't be deleted.")
    with pool.connection() as c:
        u = _zone_uses(c, zone_id)
        if u["areas"] or u["staff"] or u["orders"]:
            raise HTTPException(409, f"{z['name']} zone still has areas, staff or orders. Move its areas, staff and orders first.")
        c.execute("delete from zones where id = %s", (zone_id,))
    o.load(pool)
    audit.note(request, zone_name=z["name"])
    return {"offline": False, "id": zone_id, "name": z["name"], "deleted": True}


class AreaZoneIn(BaseModel):
    zone_id: str = Field(max_length=60)


@router.put("/org/areas/{slug}", tags=["org"])
def set_area_zone(slug: str, body: AreaZoneIn, request: Request):
    """Head office moves an area to another zone of its corporation (database + data/org/zones.json)"""
    p = auth.need_principal(request)
    pool = _pool(request)
    o = request.app.state.org
    o.load(pool)
    if o.corp_of(body.zone_id) != p.corporation_id:
        raise auth.forbidden("that zone is not in your corporation.")
    if not auth.can_area(request, p, slug):
        raise auth.forbidden(auth.outside(p))
    with pool.connection() as c:
        # geo-admin: a choice by hand is kept (a re-run of the area no longer moves it automatically)
        c.execute("""insert into area_zones (area_slug, zone_id, updated_by, rule, share) values (%s, %s, %s, 'set by Head office', null)
                     on conflict (area_slug) do update set zone_id = excluded.zone_id, updated_at = now(),
                     updated_by = excluded.updated_by, rule = excluded.rule, share = null""", (slug, body.zone_id, p.id))
    before = o.zone_of(slug)
    o.load(pool)
    o.fallback.pop(slug, None)
    o.write_file()
    audit.note(request, zone_name=o.zones[body.zone_id]["name"], zone_id=body.zone_id,
               from_zone=(o.zones.get(before) or {}).get("name"))
    return {"offline": False, "slug": slug, "zone_id": body.zone_id, "zone_name": o.zones[body.zone_id]["name"]}


@router.get("/org/assignees", tags=["org"])
def assignees(request: Request, area: Optional[str] = None, zone: Optional[str] = None, department: Optional[str] = None):
    """the Field users an item can be assigned to: active Field users of the area's zone (or of `zone`, a work order's
    zone), and (D72) of `department` only when given (a work order goes only to its own department's staff)"""
    p = auth.need_principal(request)
    o = request.app.state.org
    if zone:
        o.ensure(_pool(request))
        if not (o.corp_of(zone) == p.corporation_id if p.role == "head" else zone == p.zone_id):
            raise auth.forbidden("This zone is outside your " + ("corporation." if p.role == "head" else "zone."))
        z = zone
    elif area:
        auth.need_area(request, area)
        z = auth.area_zone(request, area)
    else:
        raise HTTPException(422, "Give an area or a zone.")
    pool = _pool(request)
    with pool.connection() as c:
        rows = c.execute("""select id, name, title, username, department from users where role = 'field' and active
                            and zone_id = %s and (%s::text is null or department = %s) order by name""",
                         (z, department, department)).fetchall()
    return {"offline": False, "area": area, "zone_id": z, "zone_name": (o.zones.get(z) or {}).get("name"),
            "department": department, "department_name": auth.DEPARTMENT_NAME.get(department),
            "users": [{"id": r[0], "name": r[1], "title": r[2], "username": r[3], "department": r[4],
                       "department_name": auth.DEPARTMENT_NAME.get(r[4])} for r in rows]}


USER_COLS = "id, username, name, title, role, zone_id, active, department"


@router.get("/org/users", tags=["org"])
def users(request: Request):
    """Head office: every user of its corporation; geo-admin: a zonal office: the Field staff of its own zone. Each Field
    user with the wards they cover."""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        if p.role == "zonal":
            rows = c.execute(f"select {USER_COLS} from users where corporation_id = %s and zone_id = %s and role = 'field' "
                             "order by name", (p.corporation_id, p.zone_id)).fetchall()
        else:
            rows = c.execute(f"select {USER_COLS} from users where corporation_id = %s order by role, zone_id nulls first, name",
                             (p.corporation_id,)).fetchall()
        wards = {}
        for uid, wid, num in c.execute("""select uw.user_id, w.id, w.number from user_wards uw join wards w on w.id = uw.ward_id
                                          where w.corporation_id = %s order by w.number""", (p.corporation_id,)):
            wards.setdefault(uid, []).append({"id": wid, "number": num})
    o = request.app.state.org
    return {"offline": False, "titles": TITLES, "field_titles": FIELD_TITLES, "scope": p.role,
            "zone_name": p.zone_name if p.role == "zonal" else None, "password_rule": auth.PASSWORD_RULE,
            "departments": [{"id": d, "name": auth.DEPARTMENT_NAME[d]} for d in DEPARTMENTS],
            "users": [{**dict(zip(USER_COLS.split(", "), r)), "role_label": auth.ROLE_LABEL[r[4]],
                       "demo_account": r[1] in auth.DEMO_ACCOUNTS.values(),          # D74: "Try the demo" signs in as it
                       "zone_name": (o.zones.get(r[5]) or {}).get("name"),
                       "department_name": auth.DEPARTMENT_NAME.get(r[7]), "wards": wards.get(r[0], [])} for r in rows]}


class UserIn(BaseModel):
    username: str = Field(max_length=40)
    name: str = Field(min_length=1, max_length=120)
    title: Optional[str] = Field(None, max_length=80)
    role: str
    zone_id: Optional[str] = None
    department: Optional[str] = Field(None, description="Field only: revenue | electrical | town_planning")
    password: str = Field(max_length=200, description="the rule: auth.PASSWORD_RULE")
    wards: Optional[List[str]] = Field(None, description="Field only: ward ids of its zone it covers")


@router.post("/org/users", tags=["org"], status_code=201)
def create_user(body: UserIn, request: Request):
    """Head office adds a user to its corporation (password at least 10 characters; stored as a bcrypt hash)"""
    p = auth.need_principal(request)
    pool = _pool(request)
    o = request.app.state.org
    uname = body.username.strip().lower()
    if not USERNAME.match(uname):
        raise HTTPException(422, "A user name has 2 to 40 characters: small letters, digits, dot, dash or underscore.")
    if body.role not in auth.ROLE_LABEL:
        raise HTTPException(422, "Choose a role: Head office, Zonal office or Field.")
    zone = None if body.role == "head" else body.zone_id
    if body.role != "head" and o.corp_of(zone) != p.corporation_id:
        raise HTTPException(422, "A Zonal or Field user needs a zone of your corporation.")
    dept = body.department if body.role == "field" else None
    if body.role == "field" and dept not in DEPARTMENTS:
        raise HTTPException(422, "A Field user needs a department: Revenue, Electrical or Town Planning.")
    bad = auth.password_problem(body.password, uname)                # geo-admin: strong passwords for every new one
    if bad:
        raise HTTPException(422, bad)
    with pool.connection() as c:
        if c.execute("select 1 from users where username = %s", (uname,)).fetchone():
            raise HTTPException(409, "That user name is taken.")
        ward_ids = _check_wards(c, body.wards or [], zone) if body.role == "field" else []
        uid = c.execute("""insert into users (username, name, title, role, corporation_id, zone_id, password_hash, department)
                           values (%s, %s, %s, %s, %s, %s, %s, %s) returning id""",
                        (uname, body.name.strip(), body.title, body.role, p.corporation_id, zone,
                         auth.hash_password(body.password), dept)).fetchone()[0]
        for w in ward_ids:
            c.execute("insert into user_wards (user_id, ward_id, set_by) values (%s, %s, %s)", (uid, w, p.id))
    audit.note(request, object_id=uid, target_user=uname, new_role=body.role, new_zone=zone,
               new_department=dept, wards=_ward_names(ward_ids))                               # D70 (no password)
    return {"offline": False, "id": uid, "username": uname}


class UserPatch(BaseModel):
    active: Optional[bool] = None
    zone_id: Optional[str] = None
    department: Optional[str] = None
    password: Optional[str] = Field(None, max_length=200, description="a reset: the rule auth.PASSWORD_RULE")


@router.patch("/org/users/{user_id}", tags=["org"])
def update_user(user_id: int, body: UserPatch, request: Request):
    """Head office: switch a user off / on, move a Zonal or Field user to another zone, or set a new password. Any change
    signs the user out everywhere."""
    p = auth.need_principal(request)
    pool = _pool(request)
    o = request.app.state.org
    if p.role == "zonal" and (body.active is not None or body.zone_id is not None or body.password):
        raise auth.forbidden("A zonal office sets only the department and wards of its own Field staff.")
    if body.password:
        with pool.connection() as c:
            un = c.execute("select username from users where id = %s", (user_id,)).fetchone()
        bad = auth.password_problem(body.password, un[0] if un else "")
        if bad:
            raise HTTPException(422, bad)
    with pool.connection() as c:
        row = c.execute("select role, corporation_id, username, zone_id from users where id = %s", (user_id,)).fetchone()
        # D74: a password Head office sets for someone else is temporary: they choose their own at the next sign-in
        # (demo accounts are never flagged: the demo signs in as them)
        flag = bool(body.password) and bool(row) and user_id != p.id and row[2] not in auth.DEMO_ACCOUNTS.values()
        if row:
            changed = ([("switched off" if body.active is False else "switched on")] if body.active is not None else []) + \
                      ([f"zone {(o.zones.get(body.zone_id) or {}).get('name', body.zone_id)}"] if body.zone_id is not None else []) + \
                      ([f"department {auth.DEPARTMENT_NAME.get(body.department, body.department)}"] if body.department is not None else []) + \
                      (["new password" + (" (to change at the next sign-in)" if flag else "")] if body.password else [])
            audit.note(request, target_user=row[2], changed=changed)          # D70: what changed, never the password
        if not row or row[1] != p.corporation_id:
            raise HTTPException(404, "That user is not in your corporation.")
        if p.role == "zonal" and (row[0] != "field" or row[3] != p.zone_id):
            raise auth.forbidden("A zonal office manages only the Field staff of its own zone.")
        if user_id == p.id and body.active is False:
            raise HTTPException(422, "You can’t switch off your own account.")
        if body.zone_id is not None:
            if row[0] == "head" or o.corp_of(body.zone_id) != p.corporation_id:
                raise HTTPException(422, "Only a Zonal or Field user moves, and only to a zone of your corporation.")
            c.execute("update users set zone_id = %s where id = %s", (body.zone_id, user_id))
        if body.department is not None:
            if row[0] != "field" or body.department not in DEPARTMENTS:
                raise HTTPException(422, "Only a Field user has a department: Revenue, Electrical or Town Planning.")
            c.execute("update users set department = %s where id = %s", (body.department, user_id))
        if body.active is not None:
            c.execute("update users set active = %s where id = %s", (body.active, user_id))
        if body.password:
            c.execute("update users set password_hash = %s, must_change_password = %s where id = %s",
                      (auth.hash_password(body.password), flag, user_id))
        if body.zone_id is not None and body.zone_id != row[3]:          # geo-admin: wards belong to a zone
            c.execute("delete from user_wards where user_id = %s and ward_id not in (select id from wards where zone_id = %s)",
                      (user_id, body.zone_id))
        c.execute("delete from sessions where user_id = %s", (user_id,))
    request.app.state.sessions.forget(user_id=user_id)
    return {"offline": False, "id": user_id, "must_change_password": flag if body.password else None}


# ------------------------------------------------------------------------------------------------ geo-admin: wards
def _check_wards(c, ward_ids, zone_id):
    """the ward ids must exist and lie in the user's zone (the Gazette list); 422 in one sentence otherwise"""
    ids = sorted(set(ward_ids))
    if not ids:
        return []
    rows = c.execute("select id, zone_id, number from wards where id = any(%s)", (ids,)).fetchall()
    if len(rows) != len(ids):
        raise HTTPException(422, "Some of these wards don't exist.")
    other = sorted(r[2] for r in rows if r[1] != zone_id)
    if other:
        raise HTTPException(422, f"Ward{'s' if len(other) > 1 else ''} {', '.join(map(str, other))} "
                                 f"{'are' if len(other) > 1 else 'is'} in another zone: a Field user covers wards of their own zone.")
    return ids


def _ward_names(ids):
    return [f"Ward {int(i.rsplit('_w', 1)[1])}" for i in ids][:60]


class WardsIn(BaseModel):
    wards: List[str] = Field(max_length=200, description="ward ids (e.g. ccmc_w029) of the user's zone")


@router.put("/org/users/{user_id}/wards", tags=["org"])
def set_user_wards(user_id: int, body: WardsIn, request: Request):
    """geo-admin: the wards a Field user covers (work orders of those wards go to them automatically, by department).
    Head office: any Field user of its corporation; a zonal office: its own zone's Field staff."""
    p = auth.need_principal(request)
    pool = _pool(request)
    with pool.connection() as c:
        row = c.execute("select role, corporation_id, zone_id, username from users where id = %s", (user_id,)).fetchone()
        if not row or row[1] != p.corporation_id:
            raise HTTPException(404, "That user is not in your corporation.")
        audit.note(request, target_user=row[3])
        if row[0] != "field":
            raise HTTPException(422, "Only a Field user covers wards.")
        if p.role == "zonal" and row[2] != p.zone_id:
            raise auth.forbidden("A zonal office manages only the Field staff of its own zone.")
        ids = _check_wards(c, body.wards, row[2])
        before = [r[0] for r in c.execute("select ward_id from user_wards where user_id = %s order by ward_id", (user_id,))]
        c.execute("delete from user_wards where user_id = %s", (user_id,))
        for w in ids:
            c.execute("insert into user_wards (user_id, ward_id, set_by) values (%s, %s, %s)", (user_id, w, p.id))
    audit.note(request, wards=_ward_names(ids), before=_ward_names(before))
    return {"offline": False, "id": user_id, "wards": ids}


@router.get("/org/wards", tags=["org"])
def org_wards(request: Request):
    """geo-admin: the wards of the user's corporation (a zonal office: its zone) with their zone, for filters and Settings"""
    p = auth.need_principal(request)
    o = request.app.state.org
    o.ensure(_pool(request))
    with _pool(request).connection() as c:
        rows = c.execute("""select w.id, w.number, w.name, w.zone_id, w.geom is not null, w.source from wards w
                            where w.corporation_id = %s and (%s::text is null or w.zone_id = %s) order by w.number""",
                         (p.corporation_id, p.zone_id if p.role == "zonal" else None,
                          p.zone_id if p.role == "zonal" else None)).fetchall()
    corp = o.corps.get(p.corporation_id) or {}
    return {"offline": False, "corporation_id": p.corporation_id, "wards_source": corp.get("wards_source"),
            "has_shapes": any(r[4] for r in rows),
            "wards": [{"id": r[0], "number": r[1], "name": r[2], "zone_id": r[3],
                       "zone_name": (o.zones.get(r[3]) or {}).get("name"), "has_shape": r[4]} for r in rows]}


@router.get("/org/geography", tags=["org"])
def org_geography(request: Request):
    """geo-admin: the map layers "Zones" and "Wards": outlines (simplified to about 2 m for drawing; placement uses the
    exact shapes in the database) with labels. Head office: its corporation; a zonal office: its zone."""
    p = auth.need_principal(request)
    zone = p.zone_id if p.role == "zonal" else None
    with _pool(request).connection() as c:
        zones = c.execute("""select id, name, ord, ST_AsGeoJSON(ST_SimplifyPreserveTopology(outline, 0.00002), 6),
                                    ST_Y(ST_PointOnSurface(outline)), ST_X(ST_PointOnSurface(outline))
                             from zones where corporation_id = %s and outline is not null and (%s::text is null or id = %s)
                             order by ord""", (p.corporation_id, zone, zone)).fetchall()
        wards = c.execute("""select w.id, w.number, w.zone_id, ST_AsGeoJSON(ST_SimplifyPreserveTopology(w.geom, 0.00002), 6),
                                    ST_Y(ST_PointOnSurface(w.geom)), ST_X(ST_PointOnSurface(w.geom))
                             from wards w where w.corporation_id = %s and w.geom is not null and (%s::text is null or w.zone_id = %s)
                             order by w.number""", (p.corporation_id, zone, zone)).fetchall()
        src = c.execute("select wards_source from corporations where id = %s", (p.corporation_id,)).fetchone()
    return {"offline": False, "wards_source": src[0] if src else None,
            "zones": [{"id": r[0], "name": r[1], "ord": r[2], "geometry": json.loads(r[3]), "label_at": [r[5], r[4]]} for r in zones],
            "wards": [{"id": r[0], "number": r[1], "zone_id": r[2], "geometry": json.loads(r[3]), "label_at": [r[5], r[4]]} for r in wards]}


@router.get("/areas/{slug}/wards", tags=["org"])
def area_wards(slug: str, request: Request):
    """geo-admin: where an area's findings lie: each object's ward (and rule), the counts by ward and by zone (the side
    panel and the reports), and how the area's zone was decided"""
    p = auth.need_principal(request)
    o = request.app.state.org
    with _pool(request).connection() as c:
        return ward_counts(c, o, slug, p)


def ward_counts(c, o, slug, p=None):
    rows = c.execute("""select p.object_type, p.object_id, p.ward_id, w.number, p.zone_id, p.rule, p.share,
                               p.border_ward_id, bw.number, p.approximate,
                               case p.object_type
                                 when 'building' then (select b.match_status from buildings b join areas a on a.id = b.area_id
                                                       where a.slug = p.area_slug and b.id = p.object_id)
                                 when 'asset' then (select s.register_status from assets s join areas a on a.id = s.area_id
                                                    where a.slug = p.area_slug and s.id = p.object_id) end
                        from placements p left join wards w on w.id = p.ward_id left join wards bw on bw.id = p.border_ward_id
                        where p.area_slug = %s""", (slug,)).fetchall()
    az = c.execute("select zone_id, rule, share from area_zones where area_slug = %s", (slug,)).fetchone()
    objects, by_ward, by_zone, rules = {}, {}, {}, {}
    confirm = {"border": 0, "approximate": 0, "text": f"within {BORDER_M:g} m of another ward, or an approximate position"}
    for t, oid, wid, num, zid, rule, share, bwid, bnum, approx, status in rows:
        conf = autoroute.confirm_of(wid, num, bwid, bnum, approx)            # D74: the ward border rule
        if conf:
            confirm[conf["kind"]] += 1
        objects[f"{t}:{oid}"] = {"ward": wid, "number": num, "rule": rule, **({"share": round(share, 3)} if share is not None else {}),
                                 **({"confirm": conf["text"]} if conf else {})}
        rules[rule] = rules.get(rule, 0) + 1
        for key, bucket, label in ((wid, by_ward, f"Ward {num}" if num else "No ward"),
                                   (zid, by_zone, (o.zones.get(zid) or {}).get("name") or "No zone")):
            k = key or "none"
            d = bucket.setdefault(k, {"id": key, "name": label, "buildings": 0, "not_in_register": 0, "differ": 0,
                                      "poles_streetlights": 0, "not_in_asset_register": 0, "dark_stretches": 0, "businesses": 0,
                                      **({"number": num, "zone": (o.zones.get(zid) or {}).get("name")} if bucket is by_ward else {})})
            if t == "building":
                d["buildings"] += 1
                d["not_in_register"] += status == "no_record"
                d["differ"] += status == "discrepancy"
            elif t == "asset":
                d["poles_streetlights"] += 1
                d["not_in_asset_register"] += status == "unrecorded_asset"
            elif t == "dark_stretch":
                d["dark_stretches"] += 1
            else:
                d["businesses"] += 1
    order = lambda d: (d["id"] is None, d.get("number") or 0, d["name"])   # noqa: E731
    return {"offline": False, "area": slug, "objects": objects, "rules": rules, "confirm_ward": confirm,
            "by_ward": sorted(by_ward.values(), key=order), "by_zone": sorted(by_zone.values(), key=order),
            "area_zone": ({"zone_id": az[0], "zone_name": (o.zones.get(az[0]) or {}).get("name"), "rule": az[1],
                           "share": min(1.0, az[2]) if az[2] is not None else None} if az else None)}


# ------------------------------------------------------------------------------------------------ geo-admin: own password
class PasswordIn(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(max_length=200)


@router.post("/auth/password", tags=["auth"])
def change_password(body: PasswordIn, request: Request):
    """the signed-in user sets a new password (a temporary one must be changed before anything else). The new one must
    follow the rule (auth.PASSWORD_RULE) and differ from the current one."""
    p = auth.need_principal(request)
    pool = _pool(request)
    with pool.connection() as c:
        h = c.execute("select password_hash from users where id = %s", (p.id,)).fetchone()
    if not h or not auth.check_password(body.current or "", h[0]):
        raise HTTPException(422, "The current password is not right.")
    if body.new == body.current:
        raise HTTPException(422, "Choose a password different from the current one.")
    bad = auth.password_problem(body.new, p.username or "")
    if bad:
        raise HTTPException(422, bad)
    token = request.cookies.get(auth.COOKIE)
    with pool.connection() as c:
        c.execute("update users set password_hash = %s, must_change_password = false where id = %s",
                  (auth.hash_password(body.new), p.id))
        # every other session of this user ends; this one stays
        c.execute("delete from sessions where user_id = %s and token_hash <> %s", (p.id, auth.token_hash(token or "")))
    request.app.state.sessions.forget(user_id=p.id)
    audit.note(request, target_user=p.username, changed=["own password"] + (["temporary password replaced"] if p.must_change else []))
    return {"offline": False, "changed": True}
