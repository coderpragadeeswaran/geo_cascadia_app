"""D75: Street View photos in the demo ("Try the demo"), with caps counted on the server.

A demo session's browser does not build Street View URLs itself: it asks `POST /demo/photo` for each photo view, and the
server counts it there (when the photo is served), then answers the same live Google URL the signed-in app uses (the
referrer-restricted browser key; the browser loads the image from Google). Nothing is stored but a count: the image and
the URL are never kept, on disk or in the database (Google's terms; §9.6).

The caps, the ONE place they are set:
  DEMO_PHOTOS_PER_SESSION  photo views one demo session may open (the same view again does not count twice)
  DEMO_PHOTOS_PER_DAY      photo views of all demo sessions together, per day; the day turns at midnight India time
Over a cap the answer is {"capped": "session" | "day"} and the app shows "Demo photo limit reached — sign in for full
access." The first time a session meets a cap, one audit row "demo.photo_cap" is written (never one per photo). The 360°
view stays off in the demo (heavier: a dynamic panorama per open).
"""
from datetime import date, datetime, timedelta, timezone
from typing import Optional
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from . import audit, auth

DEMO_PHOTOS_PER_SESSION = 40
DEMO_PHOTOS_PER_DAY = 300
IST = timezone(timedelta(hours=5, minutes=30))
SIZES = ("640x640", "640x400")
LOCK_KEY = 707501                       # pg_advisory_xact_lock: the day's count is exact under parallel requests
CAP_TEXT = "Demo photo limit reached — sign in for full access."

router = APIRouter(tags=["demo"])


def today_ist() -> date:
    """the counting day: India time (the cap resets at midnight IST)"""
    return datetime.now(IST).date()


def static_url(key, pano_id, heading, pitch, fov, size):
    """the Street View Static URL the signed-in app builds in the browser (web/src/components/EvidencePhoto.tsx)"""
    return (f"https://maps.googleapis.com/maps/api/streetview?size={size}&pano={quote(pano_id, safe='')}"
            f"&heading={heading:g}&pitch={pitch:g}&fov={fov:g}&return_error_code=true&key={quote(key, safe='')}")


def view_key(pano_id, heading, pitch, fov, size):
    return f"{pano_id}|{heading:.1f}|{pitch:.1f}|{fov:.1f}|{size}"


def serve(c, session_hash, key, day):
    """count one view for a demo session: (ok, cap) — ok True when it may be shown (new and under both caps, or already
    counted for this session); cap = 'session' | 'day' when refused"""
    c.execute("select pg_advisory_xact_lock(%s)", (LOCK_KEY,))
    if c.execute("select 1 from demo_photos where session_hash = %s and view_key = %s", (session_hash, key)).fetchone():
        return True, None
    n_session = c.execute("select count(*) from demo_photos where session_hash = %s", (session_hash,)).fetchone()[0]
    if n_session >= DEMO_PHOTOS_PER_SESSION:
        return False, "session"
    n_day = c.execute("select count(*) from demo_photos where day = %s", (day,)).fetchone()[0]
    if n_day >= DEMO_PHOTOS_PER_DAY:
        return False, "day"
    c.execute("insert into demo_photos (session_hash, view_key, day) values (%s, %s, %s)", (session_hash, key, day))
    return True, None


LANDING_PREFIX = "landing:"            # D78: the landing page's story photo, counted per visitor address (hashed)


def serve_landing(c, addr_hash, key, day, per_address=True):
    """D78: count one load of the landing page's story photo: (ok, cap). Every load counts (it is one Street View image
    each time; nothing is kept that could show it again). Under the same day cap as the demo (DEMO_PHOTOS_PER_DAY, all
    together) and, per visitor address (an HMAC of it, never the address), DEMO_PHOTOS_PER_SESSION a day.
    D81: per_address=False (the laptop itself) skips the per-visitor cap only; the day cap always applies."""
    c.execute("select pg_advisory_xact_lock(%s)", (LOCK_KEY,))
    sh = LANDING_PREFIX + addr_hash
    n_addr = c.execute("select count(*) from demo_photos where session_hash = %s and day = %s", (sh, day)).fetchone()[0]
    if per_address and n_addr >= DEMO_PHOTOS_PER_SESSION:
        return False, "session"
    n_day = c.execute("select count(*) from demo_photos where day = %s", (day,)).fetchone()[0]
    if n_day >= DEMO_PHOTOS_PER_DAY:
        return False, "day"
    c.execute("insert into demo_photos (session_hash, view_key, day) values (%s, %s, %s)",
              (sh, f"{key}|{day.isoformat()}|{n_addr + 1}", day))
    return True, None


def first_cap(c, session_hash, cap):
    """True the first time this session meets a cap (its one audit row), False after"""
    return c.execute("""insert into demo_photo_capped (session_hash, cap) values (%s, %s)
                        on conflict (session_hash) do nothing returning 1""", (session_hash, cap)).fetchone() is not None


def usage(c, day):
    """today's demo photo count (Under the Hood › Time and cost, Head office)"""
    served, sessions = c.execute("select count(*), count(distinct session_hash) from demo_photos where day = %s",
                                 (day,)).fetchone()
    capped = c.execute("select count(*) from demo_photo_capped where (at at time zone 'Asia/Kolkata')::date = %s",
                       (day,)).fetchone()[0]
    landing = c.execute("select count(*) from demo_photos where day = %s and session_hash like %s",
                        (day, LANDING_PREFIX + "%")).fetchone()[0]                        # D78: of `served`
    return {"day": day.isoformat(), "served": served, "sessions": sessions, "capped_sessions": capped, "landing": landing,
            "per_day": DEMO_PHOTOS_PER_DAY, "per_session": DEMO_PHOTOS_PER_SESSION}


class PhotoIn(BaseModel):
    pano_id: str = Field(min_length=1, max_length=120)
    heading: float = Field(ge=-720, le=720)
    pitch: float = Field(0.0, ge=-90, le=90)
    fov: float = Field(90.0, ge=10, le=120)
    size: str = Field("640x640")


@router.post("/demo/photo")
def demo_photo(body: PhotoIn, request: Request):
    """a demo session asks for one Street View photo view: counted here, then the live Google URL (nothing stored), or
    {"capped": "session" | "day", "text": …} over a cap. Only demo sessions ask here (the signed-in app needs no count)."""
    p = auth.need_principal(request)
    if not getattr(p, "demo", False):
        raise auth.forbidden("Only a demo session asks for photos here.")
    if body.size not in SIZES:
        raise HTTPException(422, "size must be 640x640 or 640x400")
    s = request.app.state.settings
    if not s.maps_browser_key:
        audit.skip(request)
        return {"url": None, "capped": None, "text": "Street View photos can’t be shown on this server."}
    token = request.cookies.get(auth.COOKIE) or ""
    sh = auth.token_hash(token)
    key = view_key(body.pano_id, body.heading, body.pitch, body.fov, body.size)
    with request.app.state.data.pool.connection() as c:
        with c.transaction():
            ok, cap = serve(c, sh, key, today_ist())
            first = (not ok) and first_cap(c, sh, cap)
    if ok:
        audit.skip(request)
        return {"url": static_url(s.maps_browser_key, body.pano_id, body.heading, body.pitch, body.fov, body.size),
                "capped": None}
    if first:
        audit.note(request, action="demo.photo_cap", cap=cap, per_session=DEMO_PHOTOS_PER_SESSION, per_day=DEMO_PHOTOS_PER_DAY)
    else:
        audit.skip(request)
    return {"url": None, "capped": cap, "text": CAP_TEXT}


@router.get("/demo/photos/today")
def demo_today(request: Request):
    """Head office: today's demo photo count (India time) and the caps"""
    with request.app.state.data.pool.connection() as c:
        return {"offline": False, **usage(c, today_ist())}
