"""D69: sign-in (/auth/*) and the organisation (/org/*): corporations, zones, the area -> zone map and users.
Access rules are in auth.POLICY (checked for every request); the handlers below add the corporation / zone checks."""
import re
from typing import Optional

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from . import audit, auth

router = APIRouter()
USERNAME = re.compile(r"^[a-z0-9][a-z0-9._-]{1,39}$")
TITLES = {"head": ["Commissioner", "Deputy Commissioner", "Assistant Commissioner (Revenue)"],
          "zonal": ["Zonal Assistant Commissioner", "Assistant Revenue Officer"],
          "field": ["Bill Collector", "Revenue Inspector"]}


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
            "expires_at": p.expires_at}


def can(p):
    """what the app shows; the API enforces the same rules (auth.POLICY)"""
    r = p.role
    return {"explore": r in ("head", "zonal", "offline"), "analyse": r == "head", "approve_jobs": r == "head",
            "jobs": r == "head", "review": r in ("head", "zonal", "field"), "assign": r in ("head", "zonal"),
            "hood": r in ("head", "zonal", "offline"), "trust": r in ("head", "zonal", "offline"),
            "reports": r in ("head", "zonal", "offline"), "settings": r == "head", "manage_users": r == "head",
            "edit_street_names": r == "head", "field_list": r == "field", "audit": r in ("head", "zonal"),
            # D71: work orders (Field: only its own, and it records visits); the Revenue notice list
            "workorders": r in ("head", "zonal", "field"), "create_workorders": r in ("head", "zonal"),
            "notices": r in ("head", "zonal")}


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
    areas = []
    for slug, b in res:
        if b is None:
            continue
        z = o.zone_of(slug, b)
        if o.corp_of(z) == p.corporation_id:
            areas.append({"slug": slug, "name": b["name"], "zone_id": z, "listed": slug in o.areas})
    areas.sort(key=lambda a: a["name"] or "")
    return {"offline": False, "corporation": o.corps.get(p.corporation_id), "zones": zones, "areas": areas,
            "file": "data/org/zones.json"}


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
        c.execute("""insert into area_zones (area_slug, zone_id, updated_by) values (%s, %s, %s)
                     on conflict (area_slug) do update set zone_id = excluded.zone_id, updated_at = now(),
                     updated_by = excluded.updated_by""", (slug, body.zone_id, p.id))
    before = o.zone_of(slug)
    o.load(pool)
    o.fallback.pop(slug, None)
    o.write_file()
    audit.note(request, zone_name=o.zones[body.zone_id]["name"], zone_id=body.zone_id,
               from_zone=(o.zones.get(before) or {}).get("name"))
    return {"offline": False, "slug": slug, "zone_id": body.zone_id, "zone_name": o.zones[body.zone_id]["name"]}


@router.get("/org/assignees", tags=["org"])
def assignees(area: str, request: Request):
    """the Field users a review item of `area` can be assigned to: active Field users of that area's zone"""
    p = auth.need_area(request, area)
    pool = _pool(request)
    z = auth.area_zone(request, area)
    with pool.connection() as c:
        rows = c.execute("""select id, name, title, username from users where role = 'field' and active and zone_id = %s
                            order by name""", (z,)).fetchall()
    o = request.app.state.org
    return {"offline": False, "area": area, "zone_id": z, "zone_name": (o.zones.get(z) or {}).get("name"),
            "users": [{"id": r[0], "name": r[1], "title": r[2], "username": r[3]} for r in rows]}


USER_COLS = "id, username, name, title, role, zone_id, active"


@router.get("/org/users", tags=["org"])
def users(request: Request):
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        rows = c.execute(f"select {USER_COLS} from users where corporation_id = %s order by role, zone_id nulls first, name",
                         (p.corporation_id,)).fetchall()
    o = request.app.state.org
    return {"offline": False, "titles": TITLES,
            "users": [{**dict(zip(USER_COLS.split(", "), r)), "role_label": auth.ROLE_LABEL[r[4]],
                       "zone_name": (o.zones.get(r[5]) or {}).get("name")} for r in rows]}


class UserIn(BaseModel):
    username: str = Field(max_length=40)
    name: str = Field(min_length=1, max_length=120)
    title: Optional[str] = Field(None, max_length=80)
    role: str
    zone_id: Optional[str] = None
    password: str = Field(min_length=10, max_length=200)


@router.post("/org/users", tags=["org"], status_code=201)
def create_user(body: UserIn, request: Request):
    """Head office adds a user to its corporation (password at least 10 characters; stored as a bcrypt hash)"""
    p = auth.need_principal(request)
    pool = _pool(request)
    o = request.app.state.org
    uname = body.username.strip().lower()
    if not USERNAME.match(uname):
        raise HTTPException(422, "user name: 2-40 characters, a-z, 0-9, dot, dash or underscore")
    if body.role not in auth.ROLE_LABEL:
        raise HTTPException(422, "role must be head, zonal or field")
    zone = None if body.role == "head" else body.zone_id
    if body.role != "head" and o.corp_of(zone) != p.corporation_id:
        raise HTTPException(422, "a Zonal or Field user needs a zone of your corporation")
    with pool.connection() as c:
        if c.execute("select 1 from users where username = %s", (uname,)).fetchone():
            raise HTTPException(409, "that user name is taken")
        uid = c.execute("""insert into users (username, name, title, role, corporation_id, zone_id, password_hash)
                           values (%s, %s, %s, %s, %s, %s, %s) returning id""",
                        (uname, body.name.strip(), body.title, body.role, p.corporation_id, zone,
                         auth.hash_password(body.password))).fetchone()[0]
    audit.note(request, object_id=uid, target_user=uname, new_role=body.role, new_zone=zone)        # D70 (no password)
    return {"offline": False, "id": uid, "username": uname}


class UserPatch(BaseModel):
    active: Optional[bool] = None
    zone_id: Optional[str] = None
    password: Optional[str] = Field(None, min_length=10, max_length=200)


@router.patch("/org/users/{user_id}", tags=["org"])
def update_user(user_id: int, body: UserPatch, request: Request):
    """Head office: switch a user off / on, move a Zonal or Field user to another zone, or set a new password. Any change
    signs the user out everywhere."""
    p = auth.need_principal(request)
    pool = _pool(request)
    o = request.app.state.org
    with pool.connection() as c:
        row = c.execute("select role, corporation_id, username from users where id = %s", (user_id,)).fetchone()
        if row:
            changed = ([("switched off" if body.active is False else "switched on")] if body.active is not None else []) + \
                      ([f"zone {(o.zones.get(body.zone_id) or {}).get('name', body.zone_id)}"] if body.zone_id is not None else []) + \
                      (["new password"] if body.password else [])
            audit.note(request, target_user=row[2], changed=changed)          # D70: what changed, never the password
        if not row or row[1] != p.corporation_id:
            raise HTTPException(404, "no such user in your corporation")
        if user_id == p.id and body.active is False:
            raise HTTPException(422, "you can't switch off your own account")
        if body.zone_id is not None:
            if row[0] == "head" or o.corp_of(body.zone_id) != p.corporation_id:
                raise HTTPException(422, "only a Zonal or Field user moves, and only to a zone of your corporation")
            c.execute("update users set zone_id = %s where id = %s", (body.zone_id, user_id))
        if body.active is not None:
            c.execute("update users set active = %s where id = %s", (body.active, user_id))
        if body.password:
            c.execute("update users set password_hash = %s where id = %s", (auth.hash_password(body.password), user_id))
        c.execute("delete from sessions where user_id = %s", (user_id,))
    request.app.state.sessions.forget(user_id=user_id)
    return {"offline": False, "id": user_id}
