"""D69: sign-in and roles modelled on a Tamil Nadu city corporation (Corporation -> Zones -> analysed areas).

- Head office (Commissioner / Deputy / Assistant Commissioner, Revenue): its whole corporation; Analyse, job approval,
  reports, users, zone assignments.
- Zonal office (Zonal Assistant Commissioner, Assistant Revenue Officer): the areas of its zone; review and assign review
  items to its Field users; its zone's reports. No Analyse, no users.
- Field (Bill Collector, Revenue Inspector): only the review items assigned to it, and Yes / No / Not sure on them.

Every rule is enforced HERE, on the API: `guard` runs for every request and looks the route up in POLICY. A route that is
not in POLICY is refused (deny by default; tests/test_d69_roles.py checks that every route has a rule). Worker routes
keep their own X-Worker-Token. Passwords are bcrypt hashes; a session is a random token in an httpOnly, SameSite=Lax
cookie, stored server-side as its SHA-256 with an 8-hour expiry. Failed sign-ins are rate-limited.

Offline (database down): nobody can sign in. Requests get the OFFLINE principal: the existing read-only area views only
(no review, jobs, users, settings), as before D69 for those reads.
"""
import hashlib
import json
import logging
import os
import secrets
import threading
import time
from dataclasses import dataclass
from typing import Optional

import bcrypt
from fastapi import HTTPException, Request

log = logging.getLogger("geo_cascadia")

COOKIE = "gc_session"
SESSION_HOURS = 8
FAIL_MAX = 5                    # failed sign-ins per user name within FAIL_WINDOW_S
FAIL_MAX_IP = 20                # ... and per address (an office shares one address: a higher limit)
FAIL_WINDOW_S = 15 * 60
SESSION_CACHE_S = 60            # a session is re-read from the database at most once a minute (sign-out clears it at once)
# D74: "Try the demo" (landing page). A demo session signs in as one of these demo accounts, READ ONLY on the server:
# every change is refused with DEMO_MESSAGE, nothing it does is written to the audit log (except its one "demo
# session" row), and it never asks Google for a Street View photo. Demo accounts are never flagged must_change_password.
DEMO_ACCOUNTS = {"head": "coimbatore.commissioner", "zonal": "north.zonal", "field": "north.field1"}
DEMO_HOURS = 2
DEMO_MESSAGE = "Read only — changes are not saved."
DEMO_MAX = 20                   # demo sessions per address within FAIL_WINDOW_S
ROLE_LABEL = {"head": "Head office", "zonal": "Zonal office", "field": "Field", "platform": "Platform admin"}
# D72: the department of a Field user (ids of data/org/departments.json; names to confirm with the corporation)
DEPARTMENT_NAME = {"revenue": "Revenue", "electrical": "Engineering – Electrical", "town_planning": "Town Planning"}


# ------------------------------------------------------------------------------------------------ passwords, tokens
PASSWORD_RULE = ("At least 10 characters, with an uppercase letter, a lowercase letter, a digit and a special character "
                 "(such as ! # @ -), and not the user name.")


def password_problem(pw: str, username: str = "") -> Optional[str]:
    """geo-admin: the rule for every NEW or RESET password (existing demo passwords are left as they are). None = fine,
    else one plain sentence saying what is missing."""
    pw = pw or ""
    miss = []
    if len(pw) < 10:
        miss.append("at least 10 characters")
    if not any(ch.isupper() for ch in pw):
        miss.append("an uppercase letter")
    if not any(ch.islower() for ch in pw):
        miss.append("a lowercase letter")
    if not any(ch.isdigit() for ch in pw):
        miss.append("a digit")
    if not any(not ch.isalnum() and not ch.isspace() for ch in pw):
        miss.append("a special character (such as ! # @ -)")
    u = (username or "").strip().lower()
    if u and (pw.lower() == u or (len(u) >= 4 and u in pw.lower())):
        return "The password can't be or contain the user name."
    if miss:
        return "The password needs " + (", ".join(miss[:-1]) + " and " + miss[-1] if len(miss) > 1 else miss[0]) + "."
    return None


def temporary_password() -> str:
    """a random password that meets the rule (16 characters: 4 classes guaranteed, shuffled)"""
    import string
    rnd = secrets.SystemRandom()
    sets = [string.ascii_uppercase, string.ascii_lowercase, string.digits, "!#@-_%+="]
    chars = [rnd.choice(x) for x in sets] + [rnd.choice("".join(sets)) for _ in range(12)]
    rnd.shuffle(chars)
    return "".join(chars)


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt(12)).decode("ascii")


def check_password(pw: str, h: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode("utf-8"), h.encode("ascii"))
    except (ValueError, TypeError):
        return False


_DUMMY = None


def dummy_check(pw):
    """same cost as a real check when the user name is unknown (no timing hint that a name exists)"""
    global _DUMMY
    _DUMMY = _DUMMY or hash_password(secrets.token_urlsafe(12))
    check_password(pw, _DUMMY)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


# ------------------------------------------------------------------------------------------------ the signed-in user
@dataclass
class Principal:
    role: str                                   # head | zonal | field | offline
    id: Optional[int] = None
    username: Optional[str] = None
    name: Optional[str] = None
    title: Optional[str] = None
    corporation_id: Optional[str] = None
    zone_id: Optional[str] = None
    corporation_name: Optional[str] = None
    zone_name: Optional[str] = None
    expires_at: float = 0.0
    department: Optional[str] = None            # D72: Field only (revenue | electrical | town_planning)
    city_name: Optional[str] = None             # D72: the corporation's city ("Coimbatore")
    must_change: bool = False                   # geo-admin: signed in with a temporary password: choose a new one first
    demo: bool = False                          # D74: a "Try the demo" session (read only)
    gis_key: Optional[int] = None               # D76: read through this GIS access key (gis.py), not a sign-in
    gis_prefix: Optional[str] = None

    def public(self):
        return {"id": self.id, "username": self.username, "name": self.name, "title": self.title, "role": self.role,
                "role_label": ROLE_LABEL.get(self.role, self.role), "corporation_id": self.corporation_id,
                "corporation_name": self.corporation_name, "zone_id": self.zone_id, "zone_name": self.zone_name,
                "department": self.department, "department_name": DEPARTMENT_NAME.get(self.department),
                "city_name": self.city_name, "change_required": self.must_change, "demo": self.demo,
                "ta": self.tamil()}

    def tamil(self):
        """D98 (P14): this user's own line in Tamil, for the field app's Tamil screens (name only when it is made of a
        zone and a title, e.g. "North Bill Collector 1"; a person's own name is never changed)"""
        from .tamilnames import office_words
        try:
            return office_words({"name": self.name, "title": self.title, "role_label": ROLE_LABEL.get(self.role, self.role),
                                 "zone_name": self.zone_name, "department_name": DEPARTMENT_NAME.get(self.department),
                                 "corporation_name": self.corporation_name})
        except Exception:                               # noqa: BLE001 - never fails /me
            return None


OFFLINE = Principal(role="offline", name="Offline (read only)")


# ------------------------------------------------------------------------------------------------ failed sign-ins
class RateLimit:
    def __init__(self, max_fails=FAIL_MAX, window_s=FAIL_WINDOW_S, max_ip=FAIL_MAX_IP):
        self.max, self.max_ip, self.window, self._f, self._lock = max_fails, max_ip, window_s, {}, threading.Lock()

    def _recent(self, key, now):
        xs = [t for t in self._f.get(key, []) if now - t < self.window]
        self._f[key] = xs
        return xs

    def wait_s(self, *keys):
        """seconds until another try is allowed (0 = allowed now)"""
        now = time.monotonic()
        with self._lock:
            w = 0.0
            for k in keys:
                xs = self._recent(k, now)
                n = self.max_ip if k.startswith("ip:") else self.max
                if len(xs) >= n:
                    w = max(w, self.window - (now - xs[-n]))
            return w

    def fail(self, *keys):
        now = time.monotonic()
        with self._lock:
            for k in keys:
                self._recent(k, now).append(now)

    def reset(self, *keys):
        with self._lock:
            for k in keys:
                self._f.pop(k, None)


# ------------------------------------------------------------------------------------------------ corporations, zones
ORG_FILE = ("org", "zones.json")


class Org:
    """corporations, zones and the area -> zone map (database; data/org/zones.json is the editable seed). An area that is
    in neither falls to the 'Unassigned' zone of the corporation whose city it lies in (D53 city boxes), else none."""

    def __init__(self, data_dir):
        self.path = os.path.join(data_dir, *ORG_FILE)
        self._lock = threading.Lock()
        self.loaded = 0.0
        self.corps, self.zones, self.areas, self.fallback, self.cities = {}, {}, {}, {}, []
        self.city_names = {}
        self.outlines, self.zone_outlines = {}, {}         # geo-admin: corporation / zone id -> prepared shapely geometry

    def load(self, pool):
        with pool.connection() as c:
            corps = {r[0]: {"id": r[0], "name": r[1], "city": r[2]} for r in c.execute("select id, name, city from corporations")}
            zones = {r[0]: {"id": r[0], "corporation_id": r[1], "name": r[2], "ord": r[3]}
                     for r in c.execute("select id, corporation_id, name, ord from zones")}
            areas = dict(c.execute("select area_slug, zone_id from area_zones").fetchall())
            try:                                            # the D53 city boxes (s, w, n, e); none without migration 008
                rows = c.execute("select city, ST_YMin(box), ST_XMin(box), ST_YMax(box), ST_XMax(box), name from map_cities").fetchall()
            except Exception:                               # noqa: BLE001
                rows = []
            try:                                            # geo-admin: the exact outlines (migration 018)
                outl = c.execute("""select id, ST_AsBinary(outline), outline_kind, outline_note, wards_source,
                                           (select count(*) from wards w where w.corporation_id = corporations.id and w.geom is not null)
                                    from corporations""").fetchall()
                zoutl = c.execute("select id, ST_AsBinary(outline) from zones where outline is not null").fetchall()
            except Exception:                               # noqa: BLE001
                outl, zoutl = [], []
        cities = [tuple(r[:5]) for r in rows]
        from shapely import wkb
        from shapely.prepared import prep
        outlines, zone_outlines = {}, {}
        for cid, g, kind, note, wsrc, nw in outl:
            if cid in corps:
                corps[cid].update(outline_kind=kind, outline_note=note, wards_source=wsrc, wards_with_shape=nw)
            if g is not None:
                geom = wkb.loads(bytes(g))
                outlines[cid] = (geom, prep(geom))
        for zid, g in zoutl:
            geom = wkb.loads(bytes(g))
            zone_outlines[zid] = (geom, prep(geom))
        with self._lock:
            self.corps, self.zones, self.areas, self.cities, self.loaded = corps, zones, areas, cities, time.monotonic()
            self.city_names = {r[0]: r[5] for r in rows}
            self.outlines, self.zone_outlines = outlines, zone_outlines

    def ensure(self, pool):
        """reload at most every 5 minutes (a Settings change reloads at once); raises when the database is down"""
        if pool is not None and (not self.loaded or time.monotonic() - self.loaded > 300):
            self.load(pool)

    def zone_of(self, slug, bundle=None):
        z = self.areas.get(slug)
        if z:
            return z
        if slug in self.fallback:
            return self.fallback[slug]
        if bundle is None:
            return None
        if not self.cities:                                  # not loaded yet: decide later, never cache a guess
            return None
        w, s, e, n = bundle["bbox"]
        la, lo = (s + n) / 2, (w + e) / 2
        corp = self.corp_at(la, lo)                          # geo-admin: the corporation whose outline holds the area's centre
        if corp is None:
            city = next((c for c, bs, bw, bn, be in self.cities if bs <= la <= bn and bw <= lo <= be), None)
            corp = next((c["id"] for c in self.corps.values() if city and c["city"] == city), None)
        z = f"{corp}_unassigned" if corp else None
        self.fallback[slug] = z
        return z

    def corp_of(self, zone_id):
        return (self.zones.get(zone_id) or {}).get("corporation_id")

    def corp_at(self, lat, lon):
        """geo-admin: the corporation whose outline holds the point (exact), or None"""
        from shapely.geometry import Point
        pt = Point(lon, lat)
        return next((cid for cid, (_, pg) in sorted(self.outlines.items()) if pg.covers(pt)), None)

    def city_of(self, corp_id):
        """the corporation's city: {"city", "name", "box": (s, w, n, e), "outline", "outline_kind", "outline_note"}.
        geo-admin: the box and the isolation come from the corporation OUTLINE (the union of its wards; Madurai and
        Tiruppur: the approximate stored square, labelled so; a city added by the Platform admin: its OSM outline).
        Without an outline: the D53 city box, as before. None when neither exists."""
        corp = self.corps.get(corp_id) or {}
        city = corp.get("city")
        box = next((b for b in self.cities if b[0] == city), None)
        out = self.outlines.get(corp_id)
        if not box and not out:
            return None
        name = self.city_names.get(city) or (city or "").replace("_", " ").title()
        if out:
            w, s, e, n = out[0].bounds
            return {"city": city, "name": name, "box": (s, w, n, e), "outline": out[0], "outline_kind": corp.get("outline_kind"),
                    "outline_note": corp.get("outline_note")}
        return {"city": city, "name": name, "box": tuple(float(x) for x in box[1:]), "outline": None,
                "outline_kind": "box", "outline_note": "the D53 city box"}

    def write_file(self):
        """keep data/org/zones.json in step with a change made in the app"""
        try:
            with open(self.path, encoding="utf-8") as f:
                doc = json.load(f)
        except (OSError, ValueError):
            doc = {}
        doc["areas"] = dict(sorted(self.areas.items()))
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, indent=2)
            f.write("\n")
        os.replace(tmp, self.path)


# ------------------------------------------------------------------------------------------------ sessions
class Sessions:
    def __init__(self):
        self._cache, self._lock = {}, threading.Lock()
        self.on_expired = None              # D70: called (principal, expires_at, address) once per expired session

    def _expired(self, rows, org, addr=None):
        for uid, username, name, title, role, corp, zone, exp in rows:
            if self.on_expired:
                try:
                    from datetime import datetime, timezone
                    self.on_expired(principal_from((uid, username, name, title, role, corp, zone, exp), org),
                                    datetime.fromtimestamp(float(exp), timezone.utc), addr)
                except Exception:                           # noqa: BLE001 - the audit log never fails a request
                    log.exception("audit: session expiry not recorded")

    def forget(self, th=None, user_id=None):
        with self._lock:
            if th:
                self._cache.pop(th, None)
            if user_id is not None:
                for k in [k for k, (p, _) in self._cache.items() if p.id == user_id]:
                    self._cache.pop(k, None)

    def lookup(self, pool, org, token, addr=None):
        th = token_hash(token)
        now = time.time()
        with self._lock:
            hit = self._cache.get(th)
        if hit and now - hit[1] < SESSION_CACHE_S and hit[0].expires_at > now:
            return hit[0]
        with pool.connection() as c:
            row = c.execute("""select u.id, u.username, u.name, u.title, u.role, u.corporation_id, u.zone_id,
                                      extract(epoch from s.expires_at), u.department, u.must_change_password, s.demo
                               from sessions s join users u on u.id = s.user_id
                               where s.token_hash = %s and s.expires_at > now() and u.active""", (th,)).fetchone()
        if not row:
            self.forget(th)
            # D70: an expired session met here is ended and logged once ("session expired")
            with pool.connection() as c:
                gone = c.execute("""with d as (delete from sessions where token_hash = %s and expires_at <= now()
                                                returning user_id, expires_at)
                                     select u.id, u.username, u.name, u.title, u.role, u.corporation_id, u.zone_id,
                                            extract(epoch from d.expires_at) from d join users u on u.id = d.user_id""",
                                 (th,)).fetchall()
            self._expired(gone, org, addr)
            return None
        p = principal_from(row, org)
        with self._lock:
            self._cache[th] = (p, now)
        return p

    def create(self, pool, user_id, org=None, demo=False):
        token = secrets.token_urlsafe(32)
        with pool.connection() as c:
            # D70: every expired session is ended here and logged once ("session expired"), not silently dropped
            gone = c.execute("""with d as (delete from sessions where expires_at <= now() returning user_id, expires_at)
                                 select u.id, u.username, u.name, u.title, u.role, u.corporation_id, u.zone_id,
                                        extract(epoch from d.expires_at) from d join users u on u.id = d.user_id""").fetchall()
            c.execute("""insert into sessions (token_hash, user_id, expires_at, demo)
                         values (%s, %s, now() + make_interval(hours => %s), %s)""",
                      (token_hash(token), user_id, DEMO_HOURS if demo else SESSION_HOURS, bool(demo)))
        if gone and org is not None:
            self._expired(gone, org)
        return token

    def end(self, pool, token):
        th = token_hash(token)
        self.forget(th)
        with pool.connection() as c:
            c.execute("delete from sessions where token_hash = %s", (th,))


def principal_from(row, org):
    uid, username, name, title, role, corp, zone, exp = row[:8]
    city = org.city_of(corp) if corp else None
    return Principal(role=role, id=uid, username=username, name=name, title=title, corporation_id=corp, zone_id=zone,
                     corporation_name=(org.corps.get(corp) or {}).get("name"), zone_name=(org.zones.get(zone) or {}).get("name"),
                     expires_at=float(exp or 0), department=row[8] if len(row) > 8 else None,
                     city_name=city["name"] if city else None, must_change=bool(row[9]) if len(row) > 9 else False,
                     demo=bool(row[10]) if len(row) > 10 else False)


def current(request: Request) -> Optional[Principal]:
    """the signed-in user, OFFLINE when the database is down, or None (signed out). Cached on the request."""
    if hasattr(request.state, "principal"):
        return request.state.principal
    app = request.app
    D = app.state.data
    p = None
    if not D.db_online:
        p = OFFLINE
    else:
        token = request.cookies.get(COOKIE)
        if token:
            try:
                app.state.org.ensure(D.pool)
                p = app.state.sessions.lookup(D.pool, app.state.org, token,
                                              request.client.host if request.client else None)
            except Exception as e:                          # noqa: BLE001 - the database went away: read-only views
                D.mark_offline(e)
                p = OFFLINE
        elif not D.probe():                                 # signed out: is it "sign in" or "nobody can sign in"?
            p = OFFLINE
    request.state.principal = p
    return p


# ------------------------------------------------------------------------------------------------ area / item access
def area_zone(request: Request, slug):
    org = request.app.state.org
    z = org.zone_of(slug)
    if z is None and slug not in org.fallback:
        try:
            res, _ = request.app.state.data.read(lambda s: s.bundle(slug))
            z = org.zone_of(slug, res)
        except Exception:                                   # noqa: BLE001
            z = None
    return z


def can_area(request: Request, p: Principal, slug) -> bool:
    if p.role == "offline":
        return True
    if p.role == "field":
        return False
    z = area_zone(request, slug)
    if p.role == "head":
        return z is not None and request.app.state.org.corp_of(z) == p.corporation_id
    return z is not None and z == p.zone_id


def visible_slugs(request: Request, p: Principal, slugs):
    if p.role == "field":
        return sorted({a for (_, a, _) in field_objects(request, p)} & set(slugs))
    return [s for s in slugs if can_area(request, p, s)]


def assigned(request: Request, p: Principal):
    """field: {(item_type, area slug, ref_id): review item id} assigned to this user (read once per REQUEST: the
    principal itself is cached across requests, an assignment can change at any time)"""
    got = getattr(request.state, "assigned", None)
    if got is None:
        D = request.app.state.data
        with D.pool.connection() as c:
            rows = c.execute("""select r.item_type, a.slug, r.ref_id, r.id from review_items r join areas a on a.id = r.area_id
                                where r.assigned_to = %s""", (p.id,)).fetchall()
        got = request.state.assigned = {(t, a, ref): i for t, a, ref, i in rows}
    return got


def field_objects(request: Request, p: Principal):
    """field: the objects it may open (photo, drawer): those of its assigned review items, plus (D71) the buildings and
    poles / streetlights of the work orders assigned to it. {(kind, area slug, object id): source}. Review lists still use
    `assigned` (review items only)."""
    got = getattr(request.state, "field_objects", None)
    if got is None:
        got = {k: ("review", v) for k, v in assigned(request, p).items()}
        D = request.app.state.data
        try:
            with D.pool.connection() as c:
                rows = c.execute("""select object_type, area_slug, object_id, id from work_orders where assigned_to = %s
                                    and object_type in ('building', 'asset')""", (p.id,)).fetchall()
        except Exception:                                   # noqa: BLE001 - before migration 016: review items only
            rows = []
        for t, a, ref, i in rows:
            got.setdefault((t, a, ref), ("work_order", i))
        request.state.field_objects = got
    return got


def item_area(request: Request, item_id):
    D = request.app.state.data
    with D.pool.connection() as c:
        row = c.execute("""select a.slug, r.assigned_to from review_items r join areas a on a.id = r.area_id
                           where r.id = %s""", (item_id,)).fetchone()
    return row


def need_item(request: Request, item_id):
    """the review item must be in the user's zone / corporation, or (Field) assigned to them; 404 when it doesn't exist"""
    p = need_principal(request)
    if p.role == "offline":
        from .store import OfflineError
        raise OfflineError("The database is not reachable: review is not available (read only).")
    row = item_area(request, item_id)
    if not row:
        raise HTTPException(404, f"review item {item_id} not found")
    slug, assigned_to = row
    from . import audit
    audit.note(request, area=slug)                          # D70: the item's area on its audit row (also when refused)
    if p.role == "field":
        if assigned_to != p.id:
            raise forbidden("This review item is not assigned to you.")
    elif not can_area(request, p, slug):
        raise forbidden("This review item is outside your " + ("corporation." if p.role == "head" else "zone."))
    return slug


def need_area(request: Request, slug):
    p = need_principal(request)
    if not can_area(request, p, slug):
        raise forbidden(outside(p))
    return p


def in_city(request: Request, p: Principal, lat, lon) -> bool:
    """D72 / geo-admin: is this point inside the user's corporation? Its exact OUTLINE (point in polygon); a city with
    no outline: its D53 city box. Nothing known: no (never guessed)"""
    org = request.app.state.org
    city = org.city_of(p.corporation_id)
    if not city:
        return False
    out = org.outlines.get(p.corporation_id)
    if out:
        from shapely.geometry import Point
        return out[1].covers(Point(lon, lat))
    s, w, n, e = city["box"]
    return s <= lat <= n and w <= lon <= e


def outside_city(request: Request, p: Principal):
    city = request.app.state.org.city_of(p.corporation_id)
    return f"This street is outside {city['name'] if city else 'your'} Corporation."


def need_in_city(request: Request, points):
    """D72: Analyse only inside the user's own corporation (403 otherwise; the app says the same before asking).
    `points` = [(lat, lon), ...]: every one must be inside."""
    p = need_principal(request)
    request.app.state.org.ensure(request.app.state.data.pool)
    if not all(in_city(request, p, la, lo) for la, lo in points):
        raise forbidden(outside_city(request, p))
    return p


def need_principal(request: Request) -> Principal:
    p = current(request)
    if p is None:
        raise HTTPException(401, detail="Sign in to use the app.")
    return p


def outside(p):
    if p.role == "platform":
        return "The Platform admin sees no findings, reviews or work orders."
    if p.role == "field":
        return "Field users see only the review items assigned to them."
    return "This area is outside your " + ("corporation." if p.role == "head" else "zone.")


def forbidden(msg):
    return HTTPException(403, detail=f"Not allowed: {msg}")


# ------------------------------------------------------------------------------------------------ the policy table
@dataclass(frozen=True)
class Rule:
    roles: frozenset = frozenset()       # head / zonal / field
    area: Optional[str] = None           # path parameter holding the area slug: checked against the user's zone
    offline: bool = False                # allowed for the OFFLINE principal (database down, read only)
    field_obj: Optional[tuple] = None    # Field may call it for an assigned object: (area param, kind | kind param, id param)
    why: str = ""                        # the plain 403 message
    public: bool = False
    worker: bool = False
    gis: bool = False                    # D76: the GIS link: a GIS access key or a sign-in (gis.guard)


H, Z, F, P = "head", "zonal", "field", "platform"
HZ, HZF, HO = frozenset({H, Z}), frozenset({H, Z, F}), frozenset({H})
PLATFORM = Rule(frozenset({P}), why="Only the Platform admin adds cities.")
PUBLIC = Rule(public=True)
WORKER = Rule(worker=True)
VIEW = Rule(HZ, area="slug", offline=True, why="Field users see only the review items assigned to them.")
HEAD_ONLY = Rule(HO, why="Only Head office can do this.")
JOBS = Rule(HO, why="Only Head office can see and start analyses (Jobs).")
ANALYSE_FLOW = Rule(HZ, why="Only Head office and zonal offices pick streets to analyse.")
# D72: Under the Hood and Trust are Head office pages (Zonal office: Explore, Review, Orders, Audit; Field: its own app)
HOOD = Rule(HO, area="slug", offline=True, why="Under the Hood is for Head office.")
TRUST = Rule(HO, offline=True, why="Trust is for Head office.")
REPORT = Rule(HZ, area="slug", offline=True, why="Field users can't download reports.")
REVIEW_ITEM = Rule(HZF, why="")          # checked in the handler (need_item)
AUDIT = Rule(HZ, why="Field users can't open the Audit log.")
# D71: work orders. Lists and one order: every role (Field only its own, checked in the handlers); creating, assigning,
# moving on and the notice list: Head office (its corporation) and Zonal office (its zone); the visit: Field only.
WO_ANY = Rule(HZF)
WO_EDIT = Rule(HZ, why="Only Head office and Zonal office create and manage work orders.")
WO_NOTICES = Rule(HZ, why="Field users can't open the notice list.")
GIS = Rule(gis=True)                       # D76: Head office (its city) / zonal office (its zone), by key or sign-in
GIS_KEYS = Rule(HZ, why="GIS access is for Head office and zonal offices.")


def _view_obj(kind):
    return Rule(HZ | {F}, area="area", offline=True, field_obj=("area", kind, "id"),
                why="Field users see only the review items assigned to them.")


POLICY = {
    # meta / sign-in
    ("GET", "/health"): PUBLIC, ("GET", "/config/public"): PUBLIC,
    ("GET", "/version"): PUBLIC,                        # D75: the version stamp (an area's data date only if visible)
    # D75: a demo session asks for each Street View photo (counted, capped); Head office sees today's demo count
    ("POST", "/demo/photo"): Rule(HZF, why="Only a demo session asks for photos here."),
    ("GET", "/demo/photos/today"): Rule(HO, why="Only Head office sees the demo photo count."),
    ("POST", "/auth/login"): PUBLIC, ("POST", "/auth/logout"): PUBLIC, ("GET", "/auth/me"): PUBLIC,
    # D74: the landing page (signed out): Ward 29's key numbers and drawing; "Try the demo" (a read-only session)
    ("GET", "/public/showcase"): PUBLIC, ("POST", "/auth/demo"): PUBLIC,
    ("GET", "/public/showcase/story"): PUBLIC,                       # D77: the landing page's story building
    ("POST", "/public/showcase/story/photo"): PUBLIC,                # D78: its live photo, counted under the demo caps
    # D79 (temporary): the story pool review page — open only to this laptop (showcase._local_only refuses other addresses)
    ("GET", "/local/story-pool"): PUBLIC, ("PUT", "/local/story-pool/{cid}"): PUBLIC,
    ("GET", "/docs"): PUBLIC, ("GET", "/docs/oauth2-redirect"): PUBLIC, ("GET", "/openapi.json"): PUBLIC, ("GET", "/redoc"): PUBLIC,
    ("GET", "/mapdata"): Rule(HZ, offline=True, why="Field users see only the review items assigned to them."),
    ("GET", "/model-card"): Rule(HZ, offline=True, why="Field users can't open Trust."),
    # areas (listed per user in the handler)
    ("GET", "/areas"): Rule(HZF, offline=True),
    ("GET", "/areas/{slug}"): VIEW,
    ("DELETE", "/areas/{slug}"): Rule(HO, area="slug", why="Only Head office can remove an analysed area."),
    ("GET", "/areas/{slug}/geojson"): VIEW, ("GET", "/areas/{slug}/camera-buildings"): VIEW,
    ("GET", "/areas/{slug}/street-names"): VIEW,
    ("PUT", "/areas/{slug}/street-names"): Rule(HO, area="slug", why="Only Head office can change street names."),
    ("GET", "/areas/{slug}/buildings"): VIEW, ("GET", "/areas/{slug}/assets"): VIEW, ("GET", "/areas/{slug}/unmapped"): VIEW,
    ("GET", "/buildings/{area}/{id}"): _view_obj("building"), ("GET", "/assets/{area}/{id}"): _view_obj("asset"),
    ("GET", "/areas/{slug}/imagery"): VIEW,
    ("GET", "/areas/{slug}/evidence/{kind}/{obj_id}"): Rule(HZ | {F}, area="slug", offline=True,
                                                            field_obj=("slug", "{kind}", "obj_id"),
                                                            why="Field users see only the review items assigned to them."),
    ("GET", "/photos/{pano_id}"): Rule(HZF, offline=True),
    ("GET", "/areas/{slug}/drive"): VIEW, ("GET", "/areas/{slug}/minimap"): VIEW,
    ("GET", "/areas/{slug}/report.pdf"): REPORT, ("GET", "/areas/{slug}/report.xlsx"): REPORT,
    ("GET", "/areas/{slug}/report.geojson"): REPORT, ("GET", "/areas/{slug}/report.shp.zip"): REPORT,
    ("GET", "/areas/{slug}/osm"): VIEW, ("GET", "/areas/{slug}/overture"): VIEW, ("GET", "/areas/{slug}/overture/missed"): VIEW,
    ("GET", "/areas/{slug}/lighting"): VIEW,
    ("GET", "/areas/{slug}/hood"): HOOD, ("GET", "/areas/{slug}/hood/examples"): HOOD,
    # Trust (the per-area parts are filtered to the user's areas in the handlers)
    ("GET", "/trust"): TRUST, ("GET", "/trust/sign-links"): TRUST, ("GET", "/trust/register"): TRUST,
    ("GET", "/trust/consistency"): TRUST,
    # questions (the body's area is checked in the handler)
    ("POST", "/query"): Rule(HZ, offline=True, why="Field users see only the review items assigned to them."),
    # review (each item is checked in the handler: zone, or assigned to the Field user)
    ("GET", "/review"): Rule(HZF),
    ("GET", "/review/{item_id}"): REVIEW_ITEM, ("PATCH", "/review/{item_id}"): REVIEW_ITEM,
    ("POST", "/review/{item_id}/undo"): REVIEW_ITEM, ("GET", "/review/{item_id}/events"): REVIEW_ITEM,
    ("GET", "/review/{item_id}/events/{event_id}/photo"): REVIEW_ITEM, ("GET", "/review/{item_id}/photo"): REVIEW_ITEM,
    ("POST", "/review/{item_id}/assign"): Rule(HZ, why="Only Head office and Zonal office assign review items."),
    # organisation (D69)
    ("GET", "/org"): Rule(HO, why="Only Head office can change settings."),
    ("GET", "/org/frame"): Rule(HZ, why="Field users have no map page."),        # D72: where the map opens
    ("PUT", "/org/areas/{slug}"): Rule(HO, why="Only Head office can assign areas to zones."),
    ("GET", "/org/assignees"): Rule(HZ, why="Only Head office and Zonal office assign review items."),
    ("GET", "/org/users"): Rule(HZ, why="Only Head office and zonal offices manage users."),
    ("POST", "/org/users"): Rule(HO, why="Only Head office can manage users."),
    # geo-admin: a zonal office sees and edits the wards / department of its own zone's Field staff (checked in the handler)
    ("PATCH", "/org/users/{user_id}"): Rule(HZ, why="Only Head office and zonal offices manage users."),
    ("GET", "/org/wards"): Rule(HZ, why="Field users have no map page."),
    ("GET", "/org/geography"): Rule(HZ, offline=False, why="Field users have no map page."),
    ("PUT", "/org/users/{user_id}/wards"): Rule(HZ, why="Only Head office and zonal offices set a Field user's wards."),
    ("GET", "/areas/{slug}/wards"): VIEW,
    # geo-admin: every signed-in user changes their own password (a temporary one must be changed first)
    ("POST", "/auth/password"): Rule(frozenset({H, Z, F, P}), why=""),
    # geo-admin: the Platform admin (the state / vendor team): corporations, "Add a city", its first Head office user
    ("GET", "/platform/corporations"): PLATFORM, ("POST", "/platform/cities"): PLATFORM,
    # D74: Zonal "Request analysis" -> Head office approves / declines, then marks it done (checked in the handlers)
    ("GET", "/requests"): Rule(HZ, why="Field users can't see analysis requests."),
    ("GET", "/requests/check"): Rule(frozenset({Z}), why="Only a zonal office requests an analysis of a street in its zone."),
    ("POST", "/requests"): Rule(frozenset({Z}), why="Only a zonal office requests an analysis of a street in its zone."),
    ("POST", "/requests/{rid}/decide"): Rule(HO, why="Only Head office approves or declines an analysis request."),
    ("POST", "/requests/{rid}/done"): Rule(HO, why="Only Head office marks an analysis request done."),
    # D74: zones (Settings, Head office): add a zone, rename one
    ("POST", "/org/zones"): Rule(HO, why="Only Head office adds or renames zones."),
    ("PATCH", "/org/zones/{zone_id}"): Rule(HO, why="Only Head office adds or renames zones."),
    ("DELETE", "/org/zones/{zone_id}"): Rule(HO, why="Only Head office deletes zones."),
    # D74: the border rule: a person confirms a work order's ward
    ("POST", "/workorders/{wid}/ward"): WO_EDIT,
    ("POST", "/workorders/ward-bulk"): WO_EDIT,          # D75: "Confirm ward (N)": the same ward for several
    # D76: the GIS link (OGC API – Features, read only) and the personal GIS access keys
    ("GET", "/ogc"): GIS, ("GET", "/ogc/conformance"): GIS, ("GET", "/ogc/collections"): GIS,
    ("GET", "/ogc/collections/{cid}"): GIS, ("GET", "/ogc/collections/{cid}/items"): GIS,
    ("GET", "/ogc/collections/{cid}/items/{fid}"): GIS, ("GET", "/ogc/geopackage"): GIS,
    ("GET", "/gis/keys"): GIS_KEYS, ("POST", "/gis/keys"): GIS_KEYS, ("DELETE", "/gis/keys/{kid}"): GIS_KEYS,
    # the audit log (D70): Head office its corporation, Zonal office its zone (filtered in the handlers); Field never
    ("GET", "/audit"): AUDIT, ("GET", "/audit/options"): AUDIT, ("GET", "/audit/export.csv"): AUDIT,
    ("POST", "/audit/verify"): AUDIT,
    ("POST", "/audit/open"): Rule(HZF),                 # "opened an object": checked in the handler like reading it
    # work orders and the notice list (D71)
    ("GET", "/workorders/meta"): WO_ANY, ("GET", "/workorders"): WO_ANY, ("GET", "/workorders/{wid}"): WO_ANY,
    ("GET", "/workorders/{wid}/plan"): WO_ANY, ("GET", "/workorders/{wid}/photo"): WO_ANY,
    ("GET", "/workorders/map"): Rule(HZ, why="Field users see only the work orders assigned to them."),
    ("POST", "/workorders"): WO_EDIT, ("POST", "/workorders/bulk"): WO_EDIT, ("POST", "/workorders/{wid}/assign"): WO_EDIT,
    ("POST", "/workorders/{wid}/status"): WO_EDIT,
    ("POST", "/workorders/{wid}/zone"): Rule(HO, why="Only Head office sends a work order to a zone."), ("PATCH", "/workorders/{wid}"): WO_EDIT,
    ("POST", "/workorders/{wid}/visit"): Rule(frozenset({F}), why="Only the Field user the work order is assigned to records the visit."),
    ("POST", "/workorders/remind"): WO_EDIT,              # D90: a reminder about overdue orders (preview first)
    # D90: the assistant ("Ask"): every signed-in office and field user; each tool calls the routes above as the user
    ("POST", "/copilot/ask"): Rule(HZF, why="The assistant is for signed-in staff."),
    ("POST", "/copilot/confirm"): Rule(HZF, why="The assistant is for signed-in staff."),
    ("POST", "/copilot/cancel"): Rule(HZF, why="The assistant is for signed-in staff."),
    ("POST", "/copilot/undo"): Rule(HZF, why="The assistant is for signed-in staff."),
    ("GET", "/copilot/chats"): Rule(HZF, why="The assistant is for signed-in staff."),
    ("GET", "/copilot/chats/{chat_id}"): Rule(HZF, why="The assistant is for signed-in staff."),
    # D92: delete one / all of the person's OWN conversations (the handler only touches rows with their user id)
    ("DELETE", "/copilot/chats/{chat_id}"): Rule(HZF, why="The assistant is for signed-in staff."),
    ("DELETE", "/copilot/chats"): Rule(HZF, why="The assistant is for signed-in staff."),
    ("GET", "/copilot/nudge"): Rule(HZF, why="The assistant is for signed-in staff."),
    ("POST", "/copilot/nudge/dismiss"): Rule(HZF, why="The assistant is for signed-in staff."),
    ("GET", "/copilot/status"): Rule(HZF, why="The assistant is for signed-in staff."),
    ("GET", "/workorders/notices"): WO_NOTICES, ("POST", "/workorders/notices/draft"): WO_NOTICES,
    ("GET", "/workorders/notices.pdf"): WO_NOTICES, ("GET", "/workorders/notices.xlsx"): WO_NOTICES,
    # D82: deadlines (due days per work-order type: Head office edits), the bell (each user only their own), the zone
    # scorecard (Head office: its city; zonal office: its zone vs the city average; never Field), the property timeline
    # (Head office its city, zonal office its zone, Field only its assigned work: checked in timeline._access)
    ("GET", "/org/due-days"): Rule(HZ, why="Field users can't open Settings."),
    ("PUT", "/org/due-days"): Rule(HO, why="Only Head office sets the default due days."),
    ("GET", "/notifications"): Rule(HZF), ("POST", "/notifications/read"): Rule(HZF),
    ("GET", "/scorecard"): Rule(HZ, why="The zone scorecard is for Head office and zonal offices."),
    ("GET", "/timeline"): Rule(HZF), ("GET", "/timeline/{kind}/{area}/{obj_id}"): Rule(HZF),
    # D83: the escalation steps (Head office), the morning briefing (Head office, zonal office; Field counts its own
    # card on the phone), each user's own preferences (briefing on / off, first-login welcome done)
    ("PUT", "/org/escalation"): Rule(HO, why="Only Head office sets when late work moves up."),
    ("GET", "/briefing"): Rule(HZ, why="Field staff see their day on the My jobs screen."),
    ("POST", "/briefing/dismiss"): Rule(HZ, why="Field staff see their day on the My jobs screen."),
    ("GET", "/me/prefs"): Rule(HZF), ("PUT", "/me/prefs"): Rule(HZF),
    # D84: proof of visit — the radius (Head office sets it; every office reads it), the flagged visits and their
    # decision (zonal office its zone, Head office its corporation: checked in the handler), the Field route's start
    ("GET", "/org/visit-proof"): Rule(HZ, why="Field users can't open Settings."),
    # D95: the copilot's AI key status: Head office and the Platform admin only
    ("GET", "/ai/status"): Rule(frozenset({H, P}), why="The AI status is for Head office and the Platform admin."),
    ("POST", "/ai/status/recheck"): Rule(frozenset({H, P}), why="The AI status is for Head office and the Platform admin."),
    # D94: the Practice visit (a zonal office for its field officer, or a field officer for themself; checked in the handler)
    ("POST", "/practice"): Rule(frozenset({Z, F}), why="Practice visits are made by a zonal office or a field officer."),
    ("GET", "/practice"): Rule(frozenset({Z, F}), why="Practice visits are made by a zonal office or a field officer."),
    ("PUT", "/org/visit-proof"): Rule(HO, why="Only Head office sets how close a visit must be."),
    ("GET", "/visit-checks"): Rule(HZ, why="Field users don't review visits."),
    ("POST", "/visit-checks/{wid}"): Rule(HZ, why="Only Head office and zonal offices review visits."),
    ("GET", "/field/start"): Rule(frozenset({F}), why="Only Field staff have a day's route."),
    ("POST", "/field/place-names"): Rule(HZF, why="Street names in Tamil are for signed-in staff."),   # D98 (P11)
    # D85: the citizen self-check link — offices make / cancel it on a work order (zone checked in the handler); the
    # owner's page is public and the token is its only key (ownercheck.py); officers of the order see the owner's photo
    ("POST", "/workorders/{wid}/owner-link"): WO_EDIT, ("POST", "/workorders/{wid}/owner-link/revoke"): WO_EDIT,
    ("GET", "/workorders/{wid}/owner-photo"): WO_ANY,
    ("GET", "/org/owner-check"): Rule(HZ, why="Field users can't open Settings."),
    ("PUT", "/org/owner-check"): Rule(HO, why="Only Head office decides what an owner's answer does."),
    # D87: Set up a city (Head office, its own corporation); the field app's language (every signed-in role)
    ("GET", "/setup/city"): Rule(frozenset({H, P}), why="Only Head office (its city) or the Platform admin sets up a city."),
    ("POST", "/setup/outline/find"): Rule(frozenset({H, P}), why="Only Head office (its city) or the Platform admin sets up a city."),
    ("POST", "/setup/outline/use"): Rule(frozenset({H, P}), why="Only Head office (its city) or the Platform admin sets up a city."),
    ("POST", "/setup/boundaries/search"): Rule(frozenset({H, P}), why="Only Head office (its city) or the Platform admin sets up a city."),
    ("POST", "/setup/boundaries/upload"): Rule(frozenset({H, P}), why="Only Head office (its city) or the Platform admin sets up a city."),
    ("POST", "/setup/boundaries/use"): Rule(frozenset({H, P}), why="Only Head office (its city) or the Platform admin sets up a city."),
    ("POST", "/setup/boundaries/manual"): Rule(frozenset({H, P}), why="Only Head office (its city) or the Platform admin sets up a city."),
    ("GET", "/setup/streets"): Rule(frozenset({H, P}), why="Only Head office (its city) or the Platform admin sets up a city."),
    # Fix 1: the coverage check and the estimate are also the map Analyse flow's steps 2 and 3 (a zonal office: its zone)
    ("POST", "/setup/coverage"): Rule(frozenset({H, Z, P}), why="Field users don't analyse streets."),
    ("POST", "/setup/estimate"): Rule(frozenset({H, Z, P}), why="Field users don't analyse streets."),
    ("POST", "/setup/staff"): Rule(frozenset({H, P}), why="Only Head office or the Platform admin adds staff."),
    ("POST", "/setup/zones"): Rule(frozenset({H, P}), why="Only Head office or the Platform admin adds zones here."),
    ("GET", "/platform/gazette-cities"): PLATFORM,
    ("GET", "/owner-answers"): Rule(HZ, why="Owner answers are for Head office and zonal offices."),
    ("GET", "/me/lang"): Rule(HZF, why=""),
    ("PUT", "/me/lang"): Rule(HZF, why=""),
    ("GET", "/public/owner/{token}"): PUBLIC, ("POST", "/public/owner/{token}/photo"): PUBLIC,
    ("POST", "/public/owner/{token}/answer"): PUBLIC,
    # analyses (Analyse, the cost cap and its approval, the Jobs page)
    # Fix 1 (one analysis flow): the free steps of the map's Analyse flow (the street under a click, the planner's cost
    # estimate) are the same for a zonal office, inside its own zone (checked in jobs.py); only Head office starts a job
    ("POST", "/jobs/preview"): ANALYSE_FLOW, ("POST", "/jobs/plan-estimate"): ANALYSE_FLOW,
    ("GET", "/jobs/plan-estimate/{key}"): ANALYSE_FLOW,
    ("POST", "/jobs"): JOBS, ("GET", "/jobs"): JOBS, ("POST", "/jobs/clear-test"): JOBS, ("GET", "/jobs/{job_id}"): JOBS,
    ("GET", "/jobs/{job_id}/minimap"): JOBS, ("POST", "/jobs/{job_id}/cancel"): JOBS, ("DELETE", "/jobs/{job_id}"): JOBS,
    ("POST", "/jobs/{job_id}/approve"): Rule(HO, why="Only Head office can approve an analysis over the cost cap."),
    ("POST", "/jobs/{job_id}/retry"): JOBS, ("GET", "/worker/status"): JOBS,
    # the analysis worker: its own X-Worker-Token, unchanged
    ("POST", "/worker/next"): WORKER, ("POST", "/worker/mapdata"): WORKER, ("POST", "/worker/register"): WORKER,
    ("POST", "/worker/known"): WORKER, ("POST", "/worker/heartbeat"): WORKER, ("POST", "/worker/progress"): WORKER,
    ("POST", "/worker/fail"): WORKER, ("POST", "/worker/result"): WORKER,
}


# D74: requests a demo session may still send although they are not GET: they read or end the session (a bulk work
# order request is refused in its handler unless it is only a preview); "opened an object" and the integrity check
# write nothing for a demo session (audit.build_event skips it)
DEMO_READS = {("POST", "/auth/logout"), ("POST", "/query"), ("POST", "/audit/open"), ("POST", "/audit/verify"),
              ("POST", "/workorders/bulk"), ("POST", "/demo/photo"),
              ("PUT", "/me/prefs"), ("POST", "/briefing/dismiss"),          # D83: they save nothing for a demo session
              # D90: the assistant keeps a demo conversation in memory only; its actions go through the routes above,
              # which refuse every change of a demo session ("Read only — changes are not saved.")
              ("POST", "/copilot/ask"), ("POST", "/copilot/confirm"), ("POST", "/copilot/cancel"), ("POST", "/copilot/undo"),
              ("POST", "/copilot/nudge/dismiss"), ("POST", "/workorders/remind"),
              ("DELETE", "/copilot/chats/{chat_id}"), ("DELETE", "/copilot/chats")}     # D92: a demo's chats are in memory


def demo_refuse(p):
    """D74: for a handler that writes only in some cases (e.g. a bulk request that is not a preview)"""
    if getattr(p, "demo", False):
        raise HTTPException(403, detail=DEMO_MESSAGE)


def guard(request: Request):
    """app-wide dependency: role + zone for every route, before the handler runs"""
    route = request.scope.get("route")
    path = getattr(route, "path", None)
    method = request.method
    if method in ("HEAD", "OPTIONS"):
        return
    rule = POLICY.get((method, path))
    if rule is None:
        raise forbidden("this request is not open to any role.")
    if rule.public or rule.worker:
        return
    if rule.gis:                                         # D76: a GIS access key or the sign-in; checked in gis.guard
        from . import gis
        gis.guard(request)
        return
    p = current(request)
    if p is None:
        raise HTTPException(401, detail="Sign in to use the app.")
    if p.role == "offline":
        if not rule.offline:
            from .store import OfflineError
            raise OfflineError("The database is not reachable, so nobody can sign in: only the areas can be viewed, read "
                               "only. Review, analyses, users and settings come back with the database.")
        return
    if p.must_change and (method, path) != ("POST", "/auth/password"):
        raise forbidden("Choose a new password first: you signed in with a temporary one.")
    if p.demo and method != "GET" and (method, path) not in DEMO_READS:
        raise HTTPException(403, detail=DEMO_MESSAGE)            # D74: a demo session changes nothing
    pp = request.path_params
    if p.role not in rule.roles:
        if p.role == "field" and rule.field_obj:
            a_key, kind, id_key = rule.field_obj
            kind = pp.get(kind[1:-1]) if kind.startswith("{") else kind
            if (kind, pp.get(a_key), pp.get(id_key)) in field_objects(request, p):
                return
        raise forbidden(rule.why or "your role can't do this.")
    if p.role == "field" and rule.field_obj:            # Field in the role list via field_obj only
        a_key, kind, id_key = rule.field_obj
        kind = pp.get(kind[1:-1]) if kind.startswith("{") else kind
        if (kind, pp.get(a_key), pp.get(id_key)) not in field_objects(request, p):
            raise forbidden(rule.why)
        return
    if rule.area and not can_area(request, p, pp.get(rule.area)):
        raise forbidden(outside(p))
