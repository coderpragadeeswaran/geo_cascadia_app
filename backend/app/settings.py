"""Settings from backend/.env. Values are secrets or config; never print them (use `describe()` for logs)."""
import os
from dataclasses import dataclass, field

from dotenv import load_dotenv

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(BACKEND)
load_dotenv(os.path.join(BACKEND, ".env"))  # does not override variables already set (tests rely on this)


def _env(k, default=""):
    return os.environ.get(k, default).strip()


@dataclass
class Settings:
    database_url: str = field(default_factory=lambda: _env("DATABASE_URL"))
    supabase_url: str = field(default_factory=lambda: _env("SUPABASE_URL").rstrip("/"))
    supabase_service_key: str = field(default_factory=lambda: _env("SUPABASE_SERVICE_ROLE_KEY"))
    supabase_bucket: str = field(default_factory=lambda: _env("SUPABASE_BUCKET", "appeal-photos"))
    maps_browser_key: str = field(default_factory=lambda: _env("GOOGLE_MAPS_BROWSER_KEY"))
    map_id: str = field(default_factory=lambda: _env("GOOGLE_MAP_ID"))
    worker_token: str = field(default_factory=lambda: _env("WORKER_TOKEN"))
    # server-side Google key (never sent to the browser). The street picker uses it only to name a road that has no name
    # on OpenStreetMap where an unnamed road meets it (Geocoding API; D36). Missing / not enabled: the name is skipped.
    google_server_key: str = field(default_factory=lambda: _env("GOOGLE_PLACES_SERVER_KEY"))
    cors_origins: list = field(default_factory=lambda: [o.strip() for o in _env("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()])
    data_dir: str = field(default_factory=lambda: _env("GEO_DATA_DIR") or os.path.join(ROOT, "data"))
    offline_retry_s: float = 30.0      # once the DB is really unreachable, serve JSON for this long before trying again
    # Fix 3 (load test 27 Nov): a bounded pool per API process that WAITS for a free connection, and offline mode only after
    # several consecutive failed connects (one slow connect on this Wi-Fi used to switch the API offline for 30 s).
    # The free session pooler allows ~15 client connections in all: keep size x API workers under that (4 workers -> 3).
    db_pool_size: int = field(default_factory=lambda: int(_env("DB_POOL_SIZE", "8") or 8))
    db_pool_wait_s: float = field(default_factory=lambda: float(_env("DB_POOL_WAIT_S", "10") or 10))
    db_offline_after: int = field(default_factory=lambda: int(_env("DB_OFFLINE_AFTER", "3") or 3))
    # auto: the API tries Supabase's transaction pooler (same host, port 6543) once at start-up and keeps the session
    # pooler (DATABASE_URL, port 5432) when it does not connect quickly. session / transaction: force one.
    db_pooler: str = field(default_factory=lambda: (_env("DB_POOLER", "auto") or "auto").lower())
    worker_online_s: float = 45.0      # a worker seen within this window counts as online (heartbeat ~15 s, P6)
    max_polygon_km2: float = 1.5       # job size cap for drawn areas (a street click is capped by the picker at 1.2 km)
    # P7.2: default cost cap per job (US$). Stored on each new job; the worker pauses a job whose planned cost is above it
    # ("needs approval") before buying any photo. Jobs created earlier keep the worker cell's own cap.
    job_cost_cap_usd: float = field(default_factory=lambda: float(_env("JOB_COST_CAP_USD", "2") or 2))
    # D53: answer map questions for the covered cities from the local PostGIS copy (tools/import_osm_local.py).
    # LOCAL_MAP_DATA=0 switches it off: every map question goes to OpenStreetMap's servers, as before D53.
    local_map_data: bool = field(default_factory=lambda: _env("LOCAL_MAP_DATA", "1") != "0")

    @property
    def areas_dir(self):
        return os.path.join(self.data_dir, "areas")

    def describe(self):
        """Safe summary for logs: which settings are present, never their values."""
        return {k: bool(getattr(self, k)) for k in ("database_url", "supabase_url", "supabase_service_key",
                                                     "maps_browser_key", "map_id", "worker_token")}


# the live project, by the SHA-256 of its 20-letter ref (the ref itself is kept out of the repo)
LIVE_REF_SHA256 = "1bb47e8b9b1301ea328cd53eb751be534738cbd90749e1fc589a664943dc71eb"


def points_at_live(*urls):
    import hashlib
    import re
    refs = {m for u in urls for m in re.findall(r"(?<![a-z])[a-z]{20}(?![a-z])", u or "")}
    return any(hashlib.sha256(r.encode()).hexdigest() == LIVE_REF_SHA256 for r in refs)
