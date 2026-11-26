import json
import os
import sys

import pytest
from fastapi.testclient import TestClient

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)
# P7.2: no Google calls from tests. Without the server key the planner estimate answers "no key" at once instead of
# discovering panoramas (load_dotenv never overrides a variable that is already set).
os.environ["GOOGLE_PLACES_SERVER_KEY"] = ""
os.environ.setdefault("DEADLINE_CHECK", "0")              # D82: no background deadline check in tests

from app.main import create_app  # noqa: E402
from app.settings import ROOT, Settings  # noqa: E402

# Unroutable on purpose: simulates Supabase paused/unreachable (port 1 refuses immediately).
BAD_DB_URL = "postgresql://offline_test:not-a-password@127.0.0.1:1/none"
AREAS = ["ward29", "trichy_bharathidasan_salai", "tiruppur_uthukuli_road"]


def raw_export(slug):
    with open(os.path.join(ROOT, "data", "areas", slug, "export.json"), encoding="utf-8") as f:
        return json.load(f)


@pytest.fixture(scope="session")
def ward29():
    return raw_export("ward29")


# D69: tests sign in. Each role gets a pytest user (removed at the end of the session); the `online` client signs every
# request in as the Head office of the corporation that owns the area the request names (CCMC when it names none).
TEST_USERS = {  # user name: (role, corporation, zone)
    "pytest.head.ccmc": ("head", "ccmc", None), "pytest.head.tcmc": ("head", "tcmc", None),
    "pytest.head.tpcmc": ("head", "tpcmc", None), "pytest.head.mcmc": ("head", "mcmc", None),
    "pytest.zonal.north": ("zonal", "ccmc", "ccmc_north"), "pytest.zonal.south": ("zonal", "ccmc", "ccmc_south"),
    "pytest.field.north": ("field", "ccmc", "ccmc_north"), "pytest.field.north2": ("field", "ccmc", "ccmc_north"),
    "pytest.field.south": ("field", "ccmc", "ccmc_south"),
    # D72: an Electrical Field user of North (work orders go only to staff of their own department)
    "pytest.field.north.elec": ("field", "ccmc", "ccmc_north"), "pytest.field.north.tp": ("field", "ccmc", "ccmc_north"),
    # the review test area is a copy of the Tiruppur run: decisions in the role tests are made there
    "pytest.zonal.tpcmc": ("zonal", "tpcmc", "tpcmc_unassigned"), "pytest.field.tpcmc": ("field", "tpcmc", "tpcmc_unassigned"),
    # geo-admin: the Platform admin (no corporation, no zone)
    "pytest.platform": ("platform", None, None),
}
ZONES_FILE = os.path.join(ROOT, "data", "org", "zones.json")


def _area_corp():
    with open(ZONES_FILE, encoding="utf-8") as f:
        m = {slug: z.split("_")[0] for slug, z in json.load(f)["areas"].items()}
    m["pytest_review_items"] = "tpcmc"                       # a copy of the Tiruppur run
    return m


AREA_CORP = _area_corp()
_AREA_IN_PATH = __import__("re").compile(r"^/(?:areas|buildings|assets)/([a-z0-9_]+)")
_ITEM_IN_PATH = __import__("re").compile(r"^/review/(\d+)")
_JOB_IN_PATH = __import__("re").compile(r"^/jobs/([0-9a-f-]{36})")


class SignedIn:
    """a TestClient that sends the session cookie of the right Head office with every request (or of `as_user`)"""

    def __init__(self, client, tokens, as_user=None):
        self._c, self._tok, self._as = client, tokens, as_user

    def __getattr__(self, k):
        return getattr(self._c, k)

    def as_user(self, username):
        return SignedIn(self._c, self._tok, username)

    def anonymous(self):
        return SignedIn(self._c, self._tok, "")

    def all_areas(self):
        """D69: no user sees every corporation; the union of the four Head offices' area lists"""
        out = {}
        for corp in ("ccmc", "tcmc", "tpcmc", "mcmc"):
            for a in self.as_user(f"pytest.head.{corp}").get("/areas").json()["areas"]:
                out[a["slug"]] = a
        return list(out.values())

    def _user_for(self, url, kw):
        if self._as is not None:
            return self._as
        path, _, qs = str(url).partition("?")
        m = _AREA_IN_PATH.match(path)
        area = m.group(1) if m else None
        params = kw.get("params") or {}
        area = area or (params.get("area") if isinstance(params, dict) else None)
        area = area or next((v.split("&")[0] for k, v in (x.split("=", 1) for x in qs.split("&") if "=" in x) if k == "area"), None)
        body = kw.get("json")
        area = area or (body.get("area") if isinstance(body, dict) else None)
        # D72: Analyse is refused outside the user's corporation: a click / polygon / job goes as the Head office of the
        # city that holds it (as an area goes as the Head office of its corporation)
        pt = None
        if isinstance(body, dict) and body.get("lat") is not None and body.get("lon") is not None:
            pt = (body["lat"], body["lon"])
        elif isinstance(body, dict) and isinstance(body.get("polygon"), dict):
            try:
                lo, la = body["polygon"]["coordinates"][0][0][:2]
                pt = (la, lo)
            except (KeyError, IndexError, TypeError, ValueError):
                pt = None
        if pt and not area:
            return f"pytest.head.{self._corp_of_point(*pt)}"
        job = _JOB_IN_PATH.match(path)
        if job and not area:
            with self._c.app.state.data.pool.connection() as db:
                row = db.execute("select input from jobs where id = %s::uuid", (job.group(1),)).fetchone()
            inp = (row[0] if row else None) or {}
            if inp.get("corporation_id"):
                return f"pytest.head.{inp['corporation_id']}"
            c = inp.get("click") or {}
            if c.get("lat") is not None:
                return f"pytest.head.{self._corp_of_point(c['lat'], c['lon'])}"
            if (inp.get("polygon") or {}).get("coordinates"):
                lo, la = inp["polygon"]["coordinates"][0][0][:2]
                return f"pytest.head.{self._corp_of_point(la, lo)}"
        item = _ITEM_IN_PATH.match(path)
        if item and not area:                                # /review/{id}...: the item's area
            with self._c.app.state.data.pool.connection() as db:
                row = db.execute("select a.slug from review_items r join areas a on a.id = r.area_id where r.id = %s",
                                 (int(item.group(1)),)).fetchone()
            area = row[0] if row else None
        return f"pytest.head.{self._corp(area)}"

    def _corp_of_point(self, lat, lon):
        """the corporation whose D53 city box holds the point; CCMC when none does"""
        o = self._c.app.state.org
        try:
            o.ensure(self._c.app.state.data.pool)
        except Exception:                                    # noqa: BLE001
            pass
        for city, s, w, n, e in o.cities:
            if s <= lat <= n and w <= lon <= e:
                return next((c["id"] for c in o.corps.values() if c["city"] == city), "ccmc")
        return "ccmc"

    def _corp(self, slug):
        """the corporation the APP gives the area (zones.json, else the city its box lies in); CCMC when unknown"""
        if not slug:
            return "ccmc"
        app = self._c.app
        o = app.state.org
        try:
            o.ensure(app.state.data.pool)
            z = o.zone_of(slug)
            if z is None and slug not in o.fallback:
                b, _ = app.state.data.read(lambda s: s.bundle(slug))
                z = o.zone_of(slug, b) if b else None
        except Exception:                                    # noqa: BLE001
            z = None
        return o.corp_of(z) or AREA_CORP.get(slug, "ccmc")

    def request(self, method, url, **kw):
        user = self._user_for(url, kw)
        headers = dict(kw.pop("headers", None) or {})
        if user and "cookie" not in {h.lower() for h in headers}:
            headers["Cookie"] = f"gc_session={self._tok[user]}"
        self._c.cookies.clear()
        return self._c.request(method, url, headers=headers, **kw)

    def get(self, url, **kw): return self.request("GET", url, **kw)
    def post(self, url, **kw): return self.request("POST", url, **kw)
    def put(self, url, **kw): return self.request("PUT", url, **kw)
    def patch(self, url, **kw): return self.request("PATCH", url, **kw)
    def delete(self, url, **kw): return self.request("DELETE", url, **kw)


@pytest.fixture(scope="session")
def test_passwords():
    import secrets
    return {u: secrets.token_urlsafe(14) for u in TEST_USERS}


@pytest.fixture(scope="session")
def online(test_passwords):
    from app import auth
    s = Settings()
    from app.settings import points_at_live
    assert not points_at_live(s.database_url, s.supabase_url), "tests never run on the live project"
    app = create_app(s)
    with TestClient(app) as c:
        if not app.state.data.probe():
            pytest.skip(f"database unreachable ({app.state.data.last_error}) — online tests skipped")
        with app.state.data.pool.connection() as db:
            for u, (role, corp, zone) in TEST_USERS.items():
                dept = None if role != "field" else {".elec": "electrical", ".tp": "town_planning"}.get(u[u.rfind("."):], "revenue")  # D72
                db.execute("""insert into users (username, name, title, role, corporation_id, zone_id, password_hash, department)
                              values (%s, %s, 'pytest', %s, %s, %s, %s, %s)
                              on conflict (username) do update set password_hash = excluded.password_hash, active = true,
                              role = excluded.role, corporation_id = excluded.corporation_id, zone_id = excluded.zone_id,
                              name = excluded.name, department = excluded.department""",
                           # Head office decisions keep the P5 marker name 'test' (rows written by tests)
                           (u, "test" if role == "head" else u, role, corp, zone, auth.hash_password(test_passwords[u]), dept))
        tokens = {}
        for u in TEST_USERS:
            r = c.post("/auth/login", json={"username": u, "password": test_passwords[u]})
            assert r.status_code == 200, r.text
            tokens[u] = r.cookies.get("gc_session")
        c.cookies.clear()
        yield SignedIn(c, tokens)
        with app.state.data.pool.connection() as db:
            # review_events is append-only, so a user who decided anything is switched off, not deleted
            db.execute("update review_items set assigned_to = null where assigned_to in (select id from users where username like 'pytest.%%')")
            db.execute("delete from sessions where user_id in (select id from users where username like 'pytest.%%')")
            db.execute("update users set active = false where username like 'pytest.%%'")
            # geo-admin: test areas removed by a test leave no zone tag or placement behind
            db.execute("delete from placements where area_slug like 'pytest%%' and area_slug not in (select slug from areas)")
            db.execute("delete from area_zones where area_slug like 'pytest%%' and area_slug not in (select slug from areas)")
            db.execute("delete from user_wards where user_id in (select id from users where username like 'pytest.%%')")


def _map_state():
    """D76: the module-wide map-data settings an app sets when it is created (mapdata's pool and caches, the pipeline's
    map source). Every create_app overwrites them for the whole test session."""
    from app import mapdata
    import geo_cascadia.area as pipeline_area
    return (mapdata._POOL, dict(mapdata._CITIES), dict(mapdata._DOWN), pipeline_area.MAP_SOURCE)


def _set_map_state(st):
    from app import mapdata
    import geo_cascadia.area as pipeline_area
    mapdata._POOL = st[0]
    mapdata._CITIES.clear(); mapdata._CITIES.update(st[1])
    mapdata._DOWN.clear(); mapdata._DOWN.update(st[2])
    pipeline_area.MAP_SOURCE = st[3]


@pytest.fixture(scope="session")
def _offline_app():
    """the offline app (database down), made once. D76: making it switched map data off for every later test of the
    session (test_d72's /mapdata check failed after test_d69_roles.py); the state before it is put back at once and
    the offline app's own state is kept for the tests that use it"""
    before = _map_state()
    with TestClient(create_app(Settings(database_url=BAD_DB_URL))) as c:
        own = _map_state()
        _set_map_state(before)
        yield c, own


@pytest.fixture
def offline(_offline_app):
    """the offline app, with its own map-data state only while the test runs (then the session's state again)"""
    c, own = _offline_app
    before = _map_state()
    _set_map_state(own)
    yield c
    _set_map_state(before)


@pytest.fixture(params=["online", "offline"])
def client(request):
    """Runs a test against the DB and against the JSON fallback: both must give the same answer."""
    return request.getfixturevalue(request.param)


# Review decisions in tests never touch real items (P5): they go to a dedicated test area, a copy of the Tiruppur run
# loaded under its own slug, removed at the end of the session (its review_items go with it; the append-only
# review_events rows stay, all written with reviewer='test').
TEST_AREA = "pytest_review_items"
TEST_REVIEWER = "test"


@pytest.fixture(scope="session")
def review_area(online):
    from app import loader
    D = online.app.state.data
    with D.pool.connection() as c:
        loader.load_area(c, os.path.join(ROOT, "data", "areas", "tiruppur_uthukuli_road"), slug=TEST_AREA)
    D.db.invalidate(TEST_AREA)
    yield TEST_AREA
    with D.pool.connection() as c:
        c.execute("delete from areas where slug = %s", (TEST_AREA,))
    D.db.invalidate()


def restore_area_zone(online, slug, path):
    """geo-admin: snapshot an area's zone row (zone, how it was decided, share) and data/org/zones.json; the returned
    function puts both back exactly (a test that moves the area must not leave it "set by Head office")"""
    with online.app.state.data.pool.connection() as db:
        row = db.execute("select zone_id, updated_by, rule, share, updated_at from area_zones where area_slug = %s", (slug,)).fetchone()
    with open(path, encoding="utf-8") as f:
        text = f.read()

    def back():
        with online.app.state.data.pool.connection() as db:
            db.execute("update area_zones set zone_id = %s, updated_by = %s, rule = %s, share = %s, updated_at = %s where area_slug = %s",
                       (*row, slug))
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        org = online.app.state.org
        org.load(online.app.state.data.pool)
        org.fallback.pop(slug, None)
    return row, back


@pytest.fixture(scope="module")
def manual_routing(online):
    """geo-admin: the D71 / D72 work-order tests check the chain by hand (Head office -> zone -> the zonal office assigns).
    Automatic routing by ward (tests/test_geo_admin.py) would assign their orders to whoever covers Ward 29 (the demo
    north.field1 does), so for these modules nobody covers a ward; every user's wards are put back afterwards."""
    with online.app.state.data.pool.connection() as db:
        kept = db.execute("select user_id, ward_id, set_by, set_at from user_wards").fetchall()
        db.execute("delete from user_wards")
    yield
    with online.app.state.data.pool.connection() as db:
        db.execute("delete from user_wards")
        for r in kept:
            db.execute("insert into user_wards (user_id, ward_id, set_by, set_at) values (%s, %s, %s, %s)", r)


def real_claimable(c):
    """real (non-test) jobs a worker asking without an id would claim: queued, waiting for keys, or interrupted.
    Tests must never claim those: resetting one loses its start time and stage (it happened to a real Colab job)."""
    return c.execute("""select count(*) from jobs where not is_test and not cancel_requested and (status in ('queued', 'expired_token')
                        or (status = 'running' and (heartbeat_at is null or heartbeat_at < now() - interval '2 minutes')))""").fetchone()[0]
