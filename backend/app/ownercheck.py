"""D85: the citizen self-check link ("Ask the owner").

Before a field visit, an office (Head office, or the zonal office of the order's zone) makes a secure link for ONE
building work order and sends it to the owner itself (WhatsApp / copy; no SMS gateway, no message is sent from here).
The owner opens it on a phone without signing in, sees only that property (area / ward, street, the street photo through
the capped photo path, what was found in plain words) and answers once: "Yes, correct" or "Something is wrong" (floors /
use / not my building / other, an optional photo, note and phone).

Security and privacy:
- the link carries a random token (D98: 32 letters / digits, ~190 bits); only its SHA-256 is stored, so the link is
  shown once, to the office that made it ("New link" replaces it). 15 days (`DAYS`), revocable, one order.
- the public answer holds no owner name, no register number, no work-order number, no other property; the token is the
  only key and opens nothing else. Wrong tokens and answers are rate-limited per address (an HMAC of it, never the
  address); one answer per link; the photo is checked and stripped like a field photo (fieldphoto.py) and stored in the
  private bucket; the owner's phone and photo are shown only to signed-in officers of that order.
- every step is a work-order event (the property timeline) and an audit row ("owner (link)").

Effects: Confirmed -> "Owner confirmed"; Head office decides per corporation (`owner_check_rules`): keep the visit at
lower priority (default) or skip the field visit (the order moves to Visited, answered by the owner). Disputed ->
priority up one step, the zonal office and the assigned field officer are notified, the answer + photo are on the order.
D98 (B2): a confirmed answer notifies the zonal office as well; the link is a plain path (/o/<token>, letters and digits
only) on its own line in the message, so WhatsApp makes the whole address one link.
"""
import hashlib
import os
import secrets
import socket
import string
import threading
import time
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, Request, Response, UploadFile
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from . import audit, auth, fieldphoto, storage

router = APIRouter()
DAYS = 15
WHAT = ("floors", "use", "not_mine", "other")
USES = ("shop", "house", "mixed", "other")
RULES = ("lower_priority", "skip_visit")
UP = {"Low": "Medium", "Medium": "High", "High": "High"}
DOWN = {"High": "Medium", "Medium": "Low", "Low": "Low"}
WHAT_WORD = {"floors": "floors", "use": "use", "not_mine": "not my building", "other": "other"}
STATUS_LABEL = {"sent": "Sent", "opened": "Opened", "confirmed": "Owner confirmed", "disputed": "Owner disputed",
                "expired": "Expired", "revoked": "Link cancelled"}
BAD_MAX, ANSWER_MAX, WINDOW_S = 20, 10, 900          # per address: wrong links / answers in 15 minutes
_hits, _hlock = {}, threading.Lock()


def _pool(request):
    from .workorders import _pool as p
    return p(request)


def _hash(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _addr(request):
    host = request.client.host if request.client else None
    return request.app.state.audit.address.hash(host) or "unknown"


def _limited(kind, who, limit):
    """True when this address went over `limit` in the window (and counts this one)"""
    now = time.monotonic()
    with _hlock:
        q = [t for t in _hits.get((kind, who), []) if now - t < WINDOW_S]
        q.append(now)
        _hits[(kind, who)] = q
        return len(q) > limit


def owner_actor(r):
    """the audit / event actor of a public answer: no person, the order's corporation and zone"""
    return SimpleNamespace(id=None, username="owner (link)", name="Owner (self-check link)", role="owner",
                           corporation_id=r["corporation_id"], zone_id=r["zone_id"], demo=False)


def shown_status(row):
    if row["status"] in ("sent", "opened") and row["expires_at"] < datetime.now(timezone.utc):
        return "expired"
    return row["status"]


def lan_base():
    """where a phone on the same network reaches the app: PUBLIC_APP_URL, else https://<this laptop's address>:5173"""
    env = (os.environ.get("PUBLIC_APP_URL") or "").strip().rstrip("/")
    if env:
        return env
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))                  # no packet is sent: it only picks the outgoing address
        ip = s.getsockname()[0]
        s.close()
    except OSError:
        ip = "localhost"
    return f"https://{ip}:5173"


# ------------------------------------------------------------------------------------------------ the finding, for the owner
def compare(request, w):
    """D86: what the owner is asked about, from the order's own finding: what the street survey recorded (use, floors;
    the outline's area for "bigger") and what the property register shows (use, floors; area / pin distance when that is
    the finding). Only values that exist in the analysis and the register; None where there is none. No owner name, no
    register or work-order number. The message an office sends and the owner's page are both worded from this."""
    kinds = list(w.get("findings") or []) or [w["kind"]]
    corp = (request.app.state.org.corps.get(w["corporation_id"]) or {}).get("name")
    out = {"kind": w["kind"], "kinds": kinds, "corporation": corp, "ward": w.get("ward_number"), "street": w["street"],
           "in_register": w["kind"] != "not_in_register", "seen": None, "register": None}
    try:
        b, _ = request.app.state.data.read(lambda s: s.bundle(w["area_slug"]))
    except Exception:                                          # noqa: BLE001 - e.g. scorecard orders: no analysed area
        b = None
    rec = next((x for x in (b or {}).get("buildings") or [] if x["id"] == w["object_id"]), None)
    if not rec:
        return out
    at = rec.get("attributes") or {}
    fl = (at.get("floors") or {}).get("value")
    area = (rec.get("footprint") or {}).get("area_m2")
    seen = {"use": (at.get("use") or {}).get("value"), "floors": int(fl) if fl is not None else None,
            "area_m2": round(area) if area and "bigger_area" in kinds else None}
    out["seen"] = seen
    if rec.get("match_status") == "no_record":
        out["in_register"] = False
        return out
    reg = rec.get("register") or {}
    ra, rd = reg.get("record_area_m2"), reg.get("record_dist_m")
    out["register"] = {"use": reg.get("record_use"),
                       "floors": int(reg["record_floors"]) if reg.get("record_floors") is not None else None,
                       "area_m2": round(ra) if ra and "bigger_area" in kinds else None,
                       "pin_m": round(rd) if rd and "wrong_pin" in kinds else None}
    return out


# ------------------------------------------------------------------------------------------------ the office side
def rule(c, corp):
    try:
        r = c.execute("select on_confirm from owner_check_rules where corporation_id = %s", (corp,)).fetchone()
    except Exception:                                          # noqa: BLE001 - before migration 026
        return "lower_priority"
    return r[0] if r else "lower_priority"


def summary(c, wid):
    """the order's latest link, for officers (the office's order page and the field officer's job)"""
    r = c.cursor(row_factory=dict_row).execute(
        """select o.*, u.name as created_name from owner_checks o left join users u on u.id = o.created_by
           where o.work_order_id = %s order by o.created_at desc limit 1""", (wid,)).fetchone()
    if not r:
        return None
    st = shown_status(r)
    iso = lambda v: v.isoformat() if v else None
    return {"id": r["id"], "ref": r["ref"], "status": st, "label": STATUS_LABEL[st], "created_by": r["created_name"],
            "created_at": iso(r["created_at"]), "expires_at": iso(r["expires_at"]), "opened_at": iso(r["opened_at"]),
            "answered_at": iso(r["answered_at"]), "what": list(r["what"] or []),
            "what_text": ", ".join(WHAT_WORD[w] for w in (r["what"] or []) if w in WHAT_WORD) or None,
            "floors": r["floors"], "use": r["use_said"], "note": r["note"], "phone": r["contact_phone"],
            "has_photo": bool(r["photo_path"]), "active": st in ("sent", "opened")}


@router.post("/workorders/{wid}/owner-link", tags=["workorders"])
def link_create(wid: int, request: Request):
    """Head office / the zone's office: a new link for this building order (an earlier open link is cancelled). The
    token is in this answer only."""
    from .workorders import event, label_of, need_wo
    p, r = need_wo(request, wid, field_ok=False)
    if r["object_type"] != "building":
        raise HTTPException(422, "Owners can be asked about buildings only.")
    if r["status"] in ("closed", "no_issue"):
        raise HTTPException(409, "This work order is closed.")
    # D98 (B3): letters and digits only (32 of 62: ~190 bits, as before), so no character ends WhatsApp's link early
    token = "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(32))
    ref = "OC-" + "".join(secrets.choice(string.ascii_uppercase.replace("O", "").replace("I", "") + "23456789") for _ in range(6))
    with _pool(request).connection() as c:
        with c.transaction():
            old = c.execute("""update owner_checks set status = 'revoked', revoked_at = now(), revoked_by = %s
                               where work_order_id = %s and status in ('sent', 'opened') returning id""", (p.id, wid)).fetchall()
            c.execute("""insert into owner_checks (token_hash, ref, work_order_id, corporation_id, zone_id, created_by,
                         expires_at, is_test) values (%s, %s, %s, %s, %s, %s, now() + %s * interval '1 day', %s)""",
                      (_hash(token), ref, wid, r["corporation_id"], r["zone_id"], p.id, DAYS, bool(r.get("is_test"))))
            event(c, wid, p, "owner_link_sent", r["status"], r["status"], ref=ref, replaced=len(old) or None)
        s = summary(c, wid)
    audit.note(request, ref=ref, replaced=len(old) or None, label=label_of(r))
    return {"offline": False, "url": f"{lan_base()}/o/{token}", "street": r["street"], "owner": s,
            "days": DAYS, "compare": compare(request, r)}         # D86: the message says why


@router.post("/workorders/{wid}/owner-link/revoke", tags=["workorders"])
def link_revoke(wid: int, request: Request):
    from .workorders import event, label_of, need_wo
    p, r = need_wo(request, wid, field_ok=False)
    with _pool(request).connection() as c:
        with c.transaction():
            got = c.execute("""update owner_checks set status = 'revoked', revoked_at = now(), revoked_by = %s
                               where work_order_id = %s and status in ('sent', 'opened') and expires_at > now()
                               returning ref""", (p.id, wid)).fetchall()
            if not got:
                raise HTTPException(409, "There is no open link to cancel.")
            event(c, wid, p, "owner_link_revoked", r["status"], r["status"], ref=got[0][0])
        s = summary(c, wid)
    audit.note(request, ref=got[0][0], label=label_of(r))
    return {"offline": False, "owner": s}


@router.get("/workorders/{wid}/owner-photo", tags=["workorders"])
def owner_photo(wid: int, request: Request):
    """a 10-minute signed link to the owner's photo (officers of the order; the assigned field officer)"""
    from .workorders import need_wo
    need_wo(request, wid)
    with _pool(request).connection() as c:
        got = c.execute("""select photo_path from owner_checks where work_order_id = %s and photo_path is not null
                           order by answered_at desc limit 1""", (wid,)).fetchone()
    if not got:
        raise HTTPException(404, "The owner sent no photo.")
    return {"offline": False, "url": storage.signed_url(request.app.state.settings, got[0]), "expires_in": 600}


@router.get("/org/owner-check", tags=["org"])
def rule_get(request: Request):
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        return {"offline": False, "on_confirm": rule(c, p.corporation_id), "default": "lower_priority", "days": DAYS}


class RuleIn(BaseModel):
    on_confirm: str = Field(description="lower_priority (keep the visit, lower priority) | skip_visit")


@router.put("/org/owner-check", tags=["org"])
def rule_put(body: RuleIn, request: Request):
    """Head office: what an owner's "Yes, correct" does to the work order"""
    p = auth.need_principal(request)
    if body.on_confirm not in RULES:
        raise HTTPException(422, "Choose: keep the visit at lower priority, or skip the field visit.")
    with _pool(request).connection() as c:
        before = rule(c, p.corporation_id)
        if body.on_confirm == "lower_priority":
            c.execute("delete from owner_check_rules where corporation_id = %s", (p.corporation_id,))
        else:
            c.execute("""insert into owner_check_rules (corporation_id, on_confirm, updated_by) values (%s, %s, %s)
                         on conflict (corporation_id) do update set on_confirm = excluded.on_confirm,
                         updated_by = excluded.updated_by, updated_at = now()""", (p.corporation_id, body.on_confirm, p.id))
    if before == body.on_confirm:
        audit.skip(request)
    else:
        audit.note(request, changed={"on_confirm": f"{before} → {body.on_confirm}"}, object_corporation=p.corporation_id)
    return rule_get(request)


# ------------------------------------------------------------------------------------------------ the public side
def _find(request, token, count_bad=True):
    """(link row, work order row) or 404 (rate-limited per address)"""
    from .workorders import _row
    if not token or len(token) > 80:
        raise HTTPException(404, "This link is not valid.")
    with _pool(request).connection() as c:
        o = c.cursor(row_factory=dict_row).execute("select * from owner_checks where token_hash = %s",
                                                   (_hash(token),)).fetchone()
        w = _row(c, o["work_order_id"]) if o else None
    if not o or not w:
        if count_bad and _limited("bad", _addr(request), BAD_MAX):
            raise HTTPException(429, "Too many tries. Please wait 15 minutes.")
        raise HTTPException(404, "This link is not valid.")
    return o, w


def _place(request, w):
    """what the owner may see: area / ward, street, what was found (codes; the page words them), whether a photo exists"""
    from .proofcheck import system_facts
    f = system_facts(request, w)
    try:
        b, _ = request.app.state.data.read(lambda s: s.bundle(w["area_slug"]))
    except Exception:                                          # noqa: BLE001
        b = None
    zone = (request.app.state.org.zones.get(w["zone_id"]) or {}).get("name")
    corp = (request.app.state.org.corps.get(w["corporation_id"]) or {}).get("name")
    from . import tamilnames
    return {"area": (b or {}).get("name") or None, "corporation": corp, "zone": zone,
            # D98 (B1): the same names in Tamil, for the page in Tamil
            "corporation_ta": tamilnames.corporation(corp), "zone_ta": tamilnames.zone(zone),
            "ward": w.get("ward_number"), "street": w["street"],
            "found": {"use": f["use"], "floors": f["floors"], "sign": f["name"], "kind": w["kind"]},
            "compare": compare(request, w),                    # D86: "We recorded" vs "Register shows"
            "photo": bool(f["views"])}


def _answer(o):
    if o["status"] not in ("confirmed", "disputed"):
        return None
    return {"answer": o["status"], "what": list(o["what"] or []), "floors": o["floors"], "use": o["use_said"],
            "note": o["note"], "photo": bool(o["photo_path"]), "at": o["answered_at"].isoformat()}


@router.get("/public/owner/{token}", tags=["public"])
def public_get(token: str, request: Request, response: Response):
    """the owner's page: only this property; marks the link opened the first time"""
    from .workorders import event, _pool as pool
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    o, w = _find(request, token)
    st = shown_status(o)
    first = o["status"] == "sent" and st == "sent"
    if first:
        with pool(request).connection() as c:
            with c.transaction():
                n = c.execute("update owner_checks set status = 'opened', opened_at = now() where id = %s and status = 'sent'",
                              (o["id"],)).rowcount
                if n:
                    event(c, w["id"], owner_actor(w), "owner_opened", w["status"], w["status"], ref=o["ref"])
        st = "opened"
        audit.note(request, who=owner_actor(w), object_id=str(w["id"]), area=w["area_slug"], ref=o["ref"])
    else:
        audit.skip(request)
    out = {"status": st, "ref": o["ref"], "expires_at": o["expires_at"].isoformat(), "answer": _answer(o)}
    if st in ("expired", "revoked"):
        return out                                             # nothing about the property once the link is closed
    return {**out, "place": _place(request, w)}


@router.post("/public/owner/{token}/photo", tags=["public"])
def public_photo(token: str, request: Request, response: Response):
    """the building's street photo for the owner's page: counted under the landing / demo photo caps, then the live
    Google URL with the referrer-restricted browser key (the browser loads it; nothing is stored or proxied here)"""
    from . import demophotos
    from .proofcheck import system_facts
    from .showcase import _served_pano, _this_laptop
    response.headers["Cache-Control"] = "no-store"
    audit.skip(request)
    o, w = _find(request, token)
    none = {"url": None, "capped": None, "attribution": "Google"}
    s = request.app.state.settings
    if shown_status(o) in ("expired", "revoked") or not s.maps_browser_key:
        return none
    v = (system_facts(request, w)["views"] or [None])[0]
    if not v:
        return none
    pano = _served_pano(request, v)
    if not pano:
        return none
    heading, pitch, fov = float(v["heading"]), float(v.get("pitch") or 0), float(v.get("fov") or 90)
    key = demophotos.view_key(pano, heading, pitch, fov, "640x640")
    client = request.client.host if request.client else None
    with _pool(request).connection() as c:
        with c.transaction():
            ok, cap = demophotos.serve_landing(c, _addr(request), key, demophotos.today_ist(), per_address=not _this_laptop(client))
    if not ok:
        return {**none, "capped": cap}
    return {"url": demophotos.static_url(s.maps_browser_key, pano, heading, pitch, fov, "640x640"), "capped": None,
            "attribution": "Google"}


@router.post("/public/owner/{token}/answer", tags=["public"])
def public_answer(token: str, request: Request,
                  answer: str = Form(..., description="confirmed | disputed"),
                  what: Optional[str] = Form(None, max_length=60, description="disputed: comma list of floors, use, not_mine, other"),
                  floors: Optional[int] = Form(None, ge=1, le=60),
                  use: Optional[str] = Form(None),
                  note: Optional[str] = Form(None, max_length=500),
                  phone: Optional[str] = Form(None, max_length=20),
                  photo: Optional[UploadFile] = File(None)):
    """the owner's one answer. Server-side checks: one answer per link, open and not expired, the choices, the phone
    (digits, + and spaces, 8–15 digits), the photo (JPEG within the field-photo limits, metadata stripped)."""
    from . import deadlines
    from .workorders import event, _row, label_of
    if _limited("answer", _addr(request), ANSWER_MAX):
        raise HTTPException(429, "Too many answers from this connection. Please wait 15 minutes.")
    o, w = _find(request, token)
    st = shown_status(o)
    if st in ("confirmed", "disputed"):
        raise HTTPException(409, "This link already has an answer.")
    if st in ("expired", "revoked"):
        raise HTTPException(410, "This link has expired. Please ask the corporation office for a new one.")
    if answer not in ("confirmed", "disputed"):
        raise HTTPException(422, "Choose Yes, correct or Something is wrong.")
    picked = [x for x in (what or "").split(",") if x]
    if answer == "disputed":
        if not picked or any(x not in WHAT for x in picked):
            raise HTTPException(422, "Choose what is wrong.")
        if use is not None and use not in USES:
            raise HTTPException(422, "Choose the use: shop, house, mixed or other.")
    else:
        picked, floors, use = [], None, None
    note = (note or "").strip()[:500] or None
    ph = (phone or "").strip() or None
    if ph:
        digits = "".join(ch for ch in ph if ch.isdigit())
        if not all(ch.isdigit() or ch in "+ -" for ch in ph) or not 8 <= len(digits) <= 15:
            raise HTTPException(422, "The phone number doesn't look right.")
    content = None
    if photo is not None and photo.filename:
        if photo.content_type != "image/jpeg":
            raise HTTPException(415, "The photo must be a JPEG.")
        try:
            content, _ = fieldphoto.prepare(photo.file.read(fieldphoto.PHOTO_MAX_BYTES + 1))
        except fieldphoto.PhotoProblem as e:
            raise HTTPException(422, str(e)) from None
    path = storage.upload_photo(request.app.state.settings, w["area_slug"], f"{w['number']}-owner-{o['ref']}", content,
                                "image/jpeg", kind="owner") if content else None
    actor = owner_actor(w)
    with _pool(request).connection() as c:
        with c.transaction():
            n = c.execute("""update owner_checks set status = %s, answered_at = now(), what = %s, floors = %s, use_said = %s,
                             note = %s, contact_phone = %s, photo_path = %s, answer_hash = %s,
                             opened_at = coalesce(opened_at, now())
                             where id = %s and status in ('sent', 'opened') and expires_at > now()""",
                          (answer, picked or None, floors, use, note, ph, path, _addr(request), o["id"])).rowcount
            if n != 1:
                raise HTTPException(409, "This link already has an answer.")
            if answer == "confirmed":
                how = rule(c, w["corporation_id"])
                if how == "skip_visit" and w["status"] in ("open", "zone", "assigned"):
                    c.execute("""update work_orders set status = 'visited', field_result = 'confirmed', visited_at = now(),
                                 field_note = 'Confirmed by the owner through the self-check link (no field visit).',
                                 updated_at = now() where id = %s""", (w["id"],))
                    event(c, w["id"], actor, "owner_confirmed", w["status"], "visited", ref=o["ref"], effect="skip_visit")
                    # R2: the job leaves the field officer's route (no longer Assigned); he is told no visit is needed.
                    # The order is with the zonal office's next step; it can assign it again for a visit.
                    if w["assigned_to"] and not w.get("is_test"):
                        deadlines.notify(c, [w["assigned_to"]], "owner_reply", w["id"], "No visit needed: the owner confirmed",
                                         f"{w['street'] or w['title']}", f"owner_skip:{o['id']}")
                else:
                    c.execute("""update work_orders set priority = %s, priority_source = 'owner confirmed (lower)',
                                 updated_at = now() where id = %s""", (DOWN[w["priority"]], w["id"]))
                    event(c, w["id"], actor, "owner_confirmed", w["status"], w["status"], ref=o["ref"],
                          effect="lower_priority", priority=f"{w['priority']} → {DOWN[w['priority']]}")
                if not w.get("is_test"):
                    # D98 (B2): a confirmed answer reaches the zonal office too, like a disputed one
                    deadlines.notify(c, deadlines._people(c, "zonal", zone=w["zone_id"]), "owner_reply", w["id"],
                                     "Owner confirmed the details", f"{w['street'] or w['title']}", f"owner_reply:{o['id']}")
            else:
                c.execute("""update work_orders set priority = %s, priority_source = 'owner disputed (higher)',
                             updated_at = now() where id = %s""", (UP[w["priority"]], w["id"]))
                event(c, w["id"], actor, "owner_disputed", w["status"], w["status"], ref=o["ref"], what=picked,
                      has_photo=bool(path), priority=f"{w['priority']} → {UP[w['priority']]}")
                if not w.get("is_test"):
                    words = ", ".join(WHAT_WORD[x] for x in picked)
                    to = deadlines._people(c, "zonal", zone=w["zone_id"]) + ([w["assigned_to"]] if w["assigned_to"] else [])
                    deadlines.notify(c, to, "owner_reply", w["id"], "Owner says something is wrong",
                                     f"{w['street'] or w['title']}: {words}", f"owner_reply:{o['id']}")
        o2 = c.cursor(row_factory=dict_row).execute("select * from owner_checks where id = %s", (o["id"],)).fetchone()
        w2 = _row(c, w["id"])
    audit.note(request, who=actor, object_id=str(w["id"]), area=w["area_slug"], ref=o["ref"], answer=answer,
               what=picked or None, has_photo=bool(path), has_phone=bool(ph), label=label_of(w2))
    return {"status": o2["status"], "ref": o2["ref"], "answer": _answer(o2)}


@router.get("/owner-answers", tags=["workorders"])
def owner_answers(request: Request, limit: int = 60):
    """D87: the latest owner answers (confirmed / disputed) in the user's scope — Head office its corporation, a zonal
    office its zone — newest first, for the phone's "Owner answers" tile"""
    p = auth.need_principal(request)
    if p.role not in ("head", "zonal"):
        raise auth.forbidden("Owner answers are for Head office and zonal offices.")
    limit = max(1, min(limit, 200))
    where, args = ("o.corporation_id = %s", [p.corporation_id]) if p.role == "head" else ("o.zone_id = %s", [p.zone_id])
    with _pool(request).connection() as c:
        rows = c.cursor(row_factory=dict_row).execute(
            f"""select o.*, w.id as wid, w.number, w.street, w.title, w.priority, w.status as wo_status, z.name as zone_name
                from owner_checks o join work_orders w on w.id = o.work_order_id left join zones z on z.id = o.zone_id
                where {where} and o.status in ('confirmed', 'disputed') and not o.is_test
                order by o.answered_at desc limit %s""", (*args, limit)).fetchall()
    audit.skip(request)
    return {"offline": False, "rows": [{
        "work_order_id": r["wid"], "number": r["number"], "street": r["street"], "title": r["title"], "priority": r["priority"],
        "zone_name": r["zone_name"], "ref": r["ref"], "status": r["status"], "label": STATUS_LABEL[r["status"]],
        "what_text": ", ".join(WHAT_WORD[x] for x in (r["what"] or []) if x in WHAT_WORD) or None, "floors": r["floors"],
        "use": r["use_said"], "note": r["note"], "has_photo": bool(r["photo_path"]),
        "answered_at": r["answered_at"].isoformat() if r["answered_at"] else None} for r in rows]}
