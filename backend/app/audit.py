"""D70: the audit log. Every action in the app, traced to a signed-in person: who (user, role, corporation, zone), what
(action, object, area), the result (ok / denied / failed), short details, a keyed hash of the client address.

- One row per action, written by ONE place: `AuditMiddleware` sees every request after its answer and logs the routes in
  `ACTIONS` (and every 403 / refused sign-in on any route). Handlers only add details (`note`) or skip a row (`skip`).
  Sign-in / sign-out / session expiry and "opened an object" are logged through the same path.
- Never blocks or fails the user's action: rows go to an in-memory queue, written by one background thread; a failed
  write goes to the API console ("audit: could not write …") and the request has already been answered.
- Tamper-evident: row_hash = SHA-256(prev_hash | canonical JSON of the row's own content); a database trigger refuses
  UPDATE / DELETE / TRUNCATE (migration 014). `verify` recomputes the chain and names the first broken row.
- Never logged: passwords, session tokens, keys, cookies, the synthetic register's owner names, the raw client address
  (`clean` drops such keys from details as a second guard; labels name objects by kind + street only).
"""
import hashlib
import hmac
import json
import logging
import os
import queue
import re
import secrets
import threading
from datetime import datetime, timezone
from typing import Optional

log = logging.getLogger("geo_cascadia")

GENESIS = "0" * 64
LOCK_KEY = 707001                       # pg_advisory_xact_lock key: one writer at a time extends the chain
COLS = ("id", "at", "user_id", "user_name", "role", "corporation_id", "zone_id", "action", "object_type", "object_id",
        "area", "area_corporation_id", "area_zone_id", "result", "details", "client_hash", "review_event_id")
SECRET_KEY = re.compile(r"pass|token|secret|cookie|session|owner|api_?key|authori", re.I)

# (method, route path) -> (action, object type, path parameter holding the object id)
ACTIONS = {
    ("POST", "/auth/login"): ("auth.login", None, None),
    ("POST", "/auth/logout"): ("auth.logout", None, None),
    ("POST", "/auth/demo"): ("auth.demo", None, None),               # D74: a demo session's one row
    ("POST", "/requests"): ("request.create", "analysis_request", None),
    ("POST", "/requests/{rid}/decide"): ("request.decide", "analysis_request", "rid"),
    ("POST", "/requests/{rid}/done"): ("request.done", "analysis_request", "rid"),
    ("POST", "/org/zones"): ("settings.zone_add", "zone", None),
    ("PATCH", "/org/zones/{zone_id}"): ("settings.zone_rename", "zone", "zone_id"),
    ("DELETE", "/org/zones/{zone_id}"): ("settings.zone_delete", "zone", "zone_id"),
    ("POST", "/workorders/{wid}/ward"): ("workorder.ward", "work_order", "wid"),
    ("POST", "/workorders/ward-bulk"): ("workorder.ward", "work_order", None),    # D75: one row per order (audit.also)
    ("POST", "/demo/photo"): ("demo.photo", None, None),
    # D76: the GIS link: reads once per key / sign-in per hour (gis._log_read), every download, key changes
    ("GET", "/ogc"): ("gis.read", None, None), ("GET", "/ogc/conformance"): ("gis.read", None, None),
    ("GET", "/ogc/collections"): ("gis.read", None, None), ("GET", "/ogc/collections/{cid}"): ("gis.read", None, None),
    ("GET", "/ogc/collections/{cid}/items"): ("gis.read", None, None),
    ("GET", "/ogc/collections/{cid}/items/{fid}"): ("gis.read", None, None),
    ("GET", "/ogc/geopackage"): ("gis.download", None, None),
    ("POST", "/gis/keys"): ("gis.key_create", "gis_key", None), ("DELETE", "/gis/keys/{kid}"): ("gis.key_revoke", "gis_key", "kid"),           # D75: logged only as "demo.photo_cap", once per session
    ("DELETE", "/copilot/chats/{chat_id}"): ("copilot.chat_delete", None, None),   # D92: no message content
    ("DELETE", "/copilot/chats"): ("copilot.chat_delete", None, None),
    ("POST", "/audit/open"): ("object.open", None, None),            # object from the body (the handler notes it)
    ("PATCH", "/review/{item_id}"): ("review.decide", "review_item", "item_id"),
    ("POST", "/review/{item_id}/undo"): ("review.undo", "review_item", "item_id"),
    ("POST", "/review/{item_id}/assign"): ("review.assign", "review_item", "item_id"),
    ("GET", "/areas/{slug}/report.pdf"): ("report.download", "report", None),
    ("GET", "/areas/{slug}/report.xlsx"): ("report.download", "report", None),
    ("GET", "/areas/{slug}/report.geojson"): ("report.download", "report", None),
    ("GET", "/areas/{slug}/report.shp.zip"): ("report.download", "report", None),
    ("POST", "/jobs/preview"): ("analyse.preview", None, None),
    ("POST", "/jobs"): ("analyse.start", "job", None),
    ("POST", "/jobs/{job_id}/approve"): ("analyse.approve", "job", "job_id"),
    ("POST", "/jobs/{job_id}/cancel"): ("analyse.cancel", "job", "job_id"),
    ("POST", "/jobs/{job_id}/retry"): ("analyse.retry", "job", "job_id"),
    ("DELETE", "/jobs/{job_id}"): ("analyse.remove", "job", "job_id"),
    ("POST", "/jobs/clear-test"): ("analyse.clear_test", None, None),
    ("DELETE", "/areas/{slug}"): ("area.delete", "area", "slug"),
    ("PUT", "/org/areas/{slug}"): ("settings.area_zone", "area", "slug"),
    ("POST", "/org/users"): ("settings.user_create", "user", None),
    ("PATCH", "/org/users/{user_id}"): ("settings.user_change", "user", "user_id"),
    ("PUT", "/areas/{slug}/street-names"): ("settings.street_name", "area", "slug"),
    ("GET", "/audit/export.csv"): ("audit.export", None, None),
    # D71: work orders and the notice list (previews and plain reads are not actions; opening one is reported by the app)
    ("POST", "/workorders"): ("workorder.create", None, None),
    ("POST", "/workorders/bulk"): ("workorder.bulk_create", None, None),
    ("POST", "/workorders/{wid}/assign"): ("workorder.assign", "work_order", "wid"),
    ("POST", "/workorders/{wid}/zone"): ("workorder.route", "work_order", "wid"),          # D72: Head office -> a zone
    ("POST", "/workorders/{wid}/visit"): ("workorder.visit", "work_order", "wid"),
    ("POST", "/workorders/{wid}/status"): ("workorder.status", "work_order", "wid"),
    ("PATCH", "/workorders/{wid}"): ("workorder.due", "work_order", "wid"),
    ("POST", "/workorders/remind"): ("workorder.remind", None, None),           # D90: one row per order (audit.also)
    ("PUT", "/org/due-days"): ("settings.due_days", None, None),                 # D82: due days per work-order type
    ("PUT", "/org/escalation"): ("settings.escalation", None, None),            # D83: the escalation steps
    ("PUT", "/org/visit-proof"): ("settings.visit_proof", None, None),         # D84: the visit radius
    ("POST", "/visit-checks/{wid}"): ("workorder.visit_check", "work_order", "wid"),   # D84: approve / send back
    ("POST", "/practice"): ("practice.create", "work_order", None),       # D94: a Practice visit at the phone's location
    # D85: the citizen self-check link (the owner's rows carry the actor "owner (link)", see ownercheck.owner_actor)
    ("POST", "/workorders/{wid}/owner-link"): ("owner.link_create", "work_order", "wid"),
    ("POST", "/workorders/{wid}/owner-link/revoke"): ("owner.link_revoke", "work_order", "wid"),
    ("GET", "/workorders/{wid}/owner-photo"): ("owner.photo", "work_order", "wid"),
    ("PUT", "/org/owner-check"): ("settings.owner_check", None, None),
    # D87: Set up a city
    ("POST", "/setup/outline/find"): ("setup.outline_find", None, None),
    ("POST", "/setup/outline/use"): ("setup.outline_use", None, None),
    ("POST", "/setup/boundaries/search"): ("setup.boundaries_search", None, None),
    ("POST", "/setup/boundaries/upload"): ("setup.boundaries_upload", None, None),
    ("POST", "/setup/boundaries/use"): ("setup.boundaries_use", None, None),
    ("POST", "/setup/boundaries/manual"): ("setup.boundaries_manual", None, None),
    ("POST", "/setup/coverage"): ("setup.coverage", None, None),
    ("POST", "/setup/estimate"): ("setup.estimate", None, None),
    ("POST", "/setup/staff"): ("setup.staff", None, None),
    ("POST", "/setup/zones"): ("setup.zone_add", "zone", None),
    ("PUT", "/me/lang"): ("settings.lang", None, None),
    ("GET", "/public/owner/{token}"): ("owner.open", "work_order", None),
    ("POST", "/public/owner/{token}/answer"): ("owner.answer", "work_order", None),
    ("GET", "/workorders/{wid}/photo"): ("workorder.photo", "work_order", "wid"),
    ("POST", "/workorders/notices/draft"): ("workorder.notices_draft", None, None),
    ("GET", "/workorders/notices.pdf"): ("workorder.notices_export", None, None),
    ("GET", "/workorders/notices.xlsx"): ("workorder.notices_export", None, None),
    ("POST", "/audit/verify"): ("audit.verify", None, None),
    # geo-admin: Field users' wards, a password change, the Platform admin's actions
    ("PUT", "/org/users/{user_id}/wards"): ("settings.user_wards", "user", "user_id"),
    ("POST", "/auth/password"): ("auth.password", None, None),
    ("GET", "/platform/corporations"): ("platform.list", None, None),
    ("POST", "/platform/cities"): ("platform.add_city", "corporation", None),
}
AREA_PARAMS = ("slug", "area")

# plain words, for the log page and the CSV
VERB = {
    "auth.login": "signed in", "auth.logout": "signed out", "auth.session_expired": "session expired",
    "object.open": "opened", "review.decide": None, "review.undo": "undid a decision on", "review.assign": None,
    "report.download": "downloaded", "analyse.preview": "previewed a street to analyse", "analyse.start": "started an analysis",
    "analyse.approve": "approved an analysis over the cost cap", "analyse.cancel": "cancelled an analysis",
    "analyse.retry": "retried an analysis", "analyse.remove": "removed an analysis from the list",
    "analyse.clear_test": "cleared test analyses", "area.delete": "deleted the area",
    "settings.area_zone": "moved an area to another zone", "settings.user_create": "created the user",
    "settings.user_change": "changed the user", "settings.street_name": "changed a street's display name",
    "audit.export": "exported the audit log (CSV)", "audit.verify": "checked the audit log's integrity",
    "audit.mark_test": "marked audit rows as test",
    "copilot.chat_delete": "deleted assistant chat history",
    "system.note": "noted",
    "workorder.create": "created work order", "workorder.bulk_create": "created work orders in bulk",
    "workorder.visit": "recorded the field visit for", "workorder.due": "changed the due date of",
    "workorder.escalate": "escalated", "settings.due_days": "changed the default due days",
    "settings.escalation": "changed the escalation steps",
    "settings.visit_proof": "changed how close a field visit must be", "workorder.visit_check": "decided the photo check of",
    "practice.create": "made a Practice visit (not a real work order)",
    "owner.link_create": "made an owner self-check link for", "owner.link_revoke": "cancelled the owner link of",
    "owner.photo": "opened the owner's photo of", "settings.owner_check": "changed what an owner's confirmation does",
    "owner.open": "opened the self-check link of", "owner.answer": "answered the self-check link of",
    "workorder.photo": "opened the field photo of", "workorder.notices_draft": "drafted notices",
    "access": "tried to",
    "settings.user_wards": "set the wards of the user", "auth.password": "changed their password",
    "platform.list": "listed the corporations", "platform.add_city": "added the city",
    "auth.demo": "started a demo session (read only)", "request.create": "requested an analysis of",
    "request.done": "marked done the analysis request for", "settings.zone_add": "added a zone",
    "settings.zone_rename": "renamed a zone", "settings.zone_delete": "deleted a zone",
    "workorder.ward": "confirmed the ward of",
    "demo.photo_cap": "reached the demo photo limit", "demo.photo": "asked for a demo photo",
    "gis.read": "read the GIS link", "gis.download": "downloaded the GeoPackage of",
    "gis.key_create": "created a GIS access key", "gis.key_revoke": "revoked a GIS access key",
    "setup.outline_find": "looked up the city outline in OpenStreetMap",
    "setup.outline_use": "kept the OpenStreetMap outline",
    "setup.boundaries_search": "searched for ward boundaries",
    "setup.boundaries_upload": "uploaded ward boundaries to check",
    "setup.boundaries_use": "switched the city to exact ward boundaries",
    "setup.boundaries_manual": "chose manual mode (no ward boundaries yet)",
    "setup.coverage": "checked map and Street View coverage of",
    "setup.estimate": "estimated an analysis of",
    "setup.staff": "added staff",
    "setup.zone_add": "added a zone (city setup)",
    "settings.lang": "changed the app language",
    "workorder.remind": "sent an overdue reminder about",
}
ACTION_LABEL = {
    "setup.outline_find": "Setup: outline looked up",
    "setup.outline_use": "Setup: outline kept",
    "setup.boundaries_search": "Setup: boundaries searched",
    "setup.boundaries_upload": "Setup: boundaries uploaded",
    "setup.boundaries_use": "Setup: boundaries used",
    "setup.boundaries_manual": "Setup: manual mode",
    "setup.coverage": "Setup: coverage check",
    "setup.estimate": "Setup: estimate",
    "setup.staff": "Setup: staff added",
    "setup.zone_add": "Setup: zone added",
    "settings.lang": "Settings: language",
    "copilot.chat_delete": "Ask: chat history deleted",
    "workorder.remind": "Work order: reminder",
    "auth.login": "Sign-in", "auth.logout": "Sign-out", "auth.session_expired": "Session expired",
    "object.open": "Opened an object", "review.decide": "Review decision", "review.undo": "Review undo",
    "review.assign": "Review assignment", "report.download": "Report download", "analyse.preview": "Analyse: preview",
    "analyse.start": "Analyse: start", "analyse.approve": "Analyse: approve over the cap", "analyse.cancel": "Analyse: cancel",
    "analyse.retry": "Analyse: retry", "analyse.remove": "Analyse: remove from list", "analyse.clear_test": "Analyse: clear test jobs",
    "area.delete": "Delete an area", "settings.area_zone": "Settings: area → zone", "settings.user_create": "Settings: user created",
    "settings.user_change": "Settings: user changed", "settings.street_name": "Settings: street name",
    "audit.export": "Audit: CSV export", "audit.verify": "Audit: integrity check", "access": "Refused request",
    "audit.mark_test": "audit rows marked as test",
    "system.note": "System note",
    "workorder.create": "Work order: create", "workorder.bulk_create": "Work orders: bulk create",
    "workorder.assign": "Work order: assign", "workorder.route": "Work order: sent to zone",
    "workorder.visit": "Work order: field visit", "practice.create": "Practice visit: made",
    "workorder.status": "Work order: status", "workorder.due": "Work order: due date",
    "workorder.escalate": "Work order: escalated (deadline check)", "settings.due_days": "Settings: due days",
    "settings.escalation": "Settings: escalation steps",
    "settings.visit_proof": "Settings: visit distance", "workorder.visit_check": "Work order: photo check decision",
    "owner.link_create": "Owner link: made", "owner.link_revoke": "Owner link: cancelled", "owner.photo": "Owner link: photo",
    "settings.owner_check": "Settings: owner confirmation", "owner.open": "Owner link: opened", "owner.answer": "Owner link: answer",
    "workorder.photo": "Work order: field photo", "workorder.notices_draft": "Notices: drafted",
    "workorder.notices_export": "Notices: download",
    "settings.user_wards": "Settings: a Field user's wards", "auth.password": "Password change",
    "platform.list": "Platform: list corporations", "platform.add_city": "Platform: add a city",
    "auth.demo": "Demo session", "request.create": "Analysis request", "request.decide": "Analysis request: decision",
    "request.done": "Analysis request: done", "settings.zone_add": "Settings: zone added",
    "settings.zone_rename": "Settings: zone renamed", "settings.zone_delete": "Settings: zone deleted",
    "workorder.ward": "Work order: ward confirmed",
    "demo.photo_cap": "Demo: photo limit reached", "demo.photo": "Demo: photo",
    "gis.read": "GIS link: read", "gis.download": "GIS link: GeoPackage", "gis.key_create": "GIS key: created",
    "gis.key_revoke": "GIS key: revoked",
}
DECISION = {"approve": "approved", "reject": "rejected", "appeal": "sent back"}
# what a refused request was trying to do (route -> plain words); anything else is named by its method + route
ATTEMPT = {
    "/areas/{slug}": "open an area", "/areas/{slug}/geojson": "load an area's map", "/areas/{slug}/hood": "open Under the hood",
    "/buildings/{area}/{id}": "open a building", "/assets/{area}/{id}": "open a pole or streetlight",
    "/areas/{slug}/evidence/{kind}/{obj_id}": "open an evidence photo", "/review": "open the Review list",
    "/review/{item_id}": "open a review item", "/jobs": "open Jobs", "/worker/status": "see the analysis worker",
    "/org": "open Settings", "/org/users": "manage users", "/org/assignees": "assign review items", "/trust": "open Trust",
    "/model-card": "open Trust", "/query": "ask a question", "/audit": "open the Audit log", "/areas": "list areas",
    "/workorders/{wid}": "open a work order", "/workorders/map": "show work orders on the map",
    "/workorders/notices": "open the notice list", "/workorders/{wid}/plan": "open a work order",
}


def now():
    return datetime.now(timezone.utc)


def iso(t):
    return t.astimezone(timezone.utc).isoformat(timespec="microseconds") if t else None


def canonical(row):
    """the row's own content as one canonical string (the values exactly as stored and read back)"""
    d = {k: row.get(k) for k in COLS}
    d["at"] = iso(d["at"]) if isinstance(d["at"], datetime) else d["at"]
    return json.dumps(d, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)


def row_hash(prev_hash, row):
    return hashlib.sha256(f"{prev_hash}|{canonical(row)}".encode("utf-8")).hexdigest()


def clean(details):
    """details: short and secret-free (a second guard; callers never pass such values)"""
    out = {}
    for k, v in (details or {}).items():
        if v is None or SECRET_KEY.search(str(k)):
            continue
        if isinstance(v, float):
            v = format(v, ".6g")
        elif isinstance(v, (list, tuple)):
            v = [str(x)[:120] for x in v[:20]]
        elif isinstance(v, dict):
            v = clean(v)
        elif not isinstance(v, (int, bool)):
            v = str(v)[:300]
        out[str(k)[:40]] = v
    return out


# ------------------------------------------------------------------------------------------------ the client address
class AddressKey:
    """HMAC key for the client address hash: AUDIT_ADDRESS_KEY from the environment, else a random key kept in the
    git-ignored data/org/audit_key.local.json (made once). Without the key the hash can't be reversed by trying addresses."""

    def __init__(self, data_dir):
        self.path = os.path.join(data_dir, "org", "audit_key.local.json")
        self._key = None

    def key(self):
        if self._key is None:
            k = os.environ.get("AUDIT_ADDRESS_KEY", "")
            if not k:
                try:
                    with open(self.path, encoding="utf-8") as f:
                        k = json.load(f)["key"]
                except (OSError, ValueError, KeyError):
                    k = secrets.token_hex(32)
                    os.makedirs(os.path.dirname(self.path), exist_ok=True)
                    with open(self.path, "w", encoding="utf-8") as f:
                        json.dump({"key": k, "about": "D70: HMAC key for audit_events.client_hash. Never commit."}, f)
            self._key = k.encode("utf-8")
        return self._key

    def test_marker(self):
        """D70: the value of the X-GC-Test-Run header that marks a request as an automated test (tools/regression.py sends
        it). Derived from the same secret key, so a browser can't forge it."""
        return hmac.new(self.key(), b"gc automated test run", hashlib.sha256).hexdigest()

    def sample_marker(self):
        """D94: the value of the X-GC-Sample header (sample data through the normal routes), from the same secret key"""
        return hmac.new(self.key(), b"gc sample data", hashlib.sha256).hexdigest()

    def hash(self, address):
        if not address:
            return None
        return hmac.new(self.key(), address.encode("utf-8"), hashlib.sha256).hexdigest()[:16]


# ------------------------------------------------------------------------------------------------ handler helpers
def _state(request):
    return request.scope.setdefault("state", {})


def note(request, **kw):
    """add details / fields to this request's audit row: object_type, object_id, area, review_event_id, result, action,
    who (a Principal, for sign-in), and anything else as details"""
    _state(request).setdefault("audit", {}).update(kw)


def skip(request):
    """this request is not an action to log (e.g. a preview still loading, a dry run). Rows added with `also` are kept."""
    _state(request)["audit_skip"] = True


def also(request, **kw):
    """D75: one MORE audit row for this request (e.g. one per order of a bulk action), with the same person, address and
    test flag as the request's own row: action, object_type, object_id, area, result, and anything else as details"""
    _state(request).setdefault("audit_more", []).append(kw)


# ------------------------------------------------------------------------------------------------ the writer
class AuditLog:
    def __init__(self, app):
        self.app = app
        self.q = queue.Queue(maxsize=10000)
        self._thread = None
        self._lock = threading.Lock()
        self.failed = 0
        self.address = AddressKey(app.state.settings.data_dir)

    def record(self, ev):
        """queue one row; never raises (a full queue or any error goes to the console only)"""
        try:
            ev.setdefault("at", now())
            self._start()
            self.q.put_nowait(ev)
        except Exception as e:                                   # noqa: BLE001
            self.failed += 1
            log.error("audit: could not queue a row for %s (%s)", ev.get("action"), type(e).__name__)

    def flush(self, timeout=15.0):
        """wait until every queued row is written (tests; shutdown)"""
        import time
        end = time.monotonic() + timeout
        while self.q.unfinished_tasks and time.monotonic() < end:
            time.sleep(0.02)
        return not self.q.unfinished_tasks

    def _start(self):
        if self._thread and self._thread.is_alive():
            return
        with self._lock:
            if not (self._thread and self._thread.is_alive()):
                self._thread = threading.Thread(target=self._run, name="audit-writer", daemon=True)
                self._thread.start()

    def _run(self):
        while True:
            ev = self.q.get()
            try:
                self.write(ev)
            except Exception as e:                               # noqa: BLE001 - never reaches the user
                self.failed += 1
                log.error("audit: could not write a row for %s (%s)", ev.get("action"), type(e).__name__)
            finally:
                self.q.task_done()

    def write(self, ev):
        D = self.app.state.data
        if D.pool is None or not D.db_online:
            raise RuntimeError("database offline")
        row = self.enrich(ev)
        with D.pool.connection() as c:
            return append(c, row, bool(ev.get("is_test")))

    # -------------------------------------------------------------------------------------------- labels, zones
    def enrich(self, ev):
        """the row as stored: the person's fields, the area's corporation / zone, a plain label for the object"""
        p = ev.get("who")
        details = dict(ev.get("details") or {})
        area = ev.get("area")
        row = {"at": ev["at"], "user_id": getattr(p, "id", None), "user_name": getattr(p, "username", None),
               "role": getattr(p, "role", None), "corporation_id": getattr(p, "corporation_id", None),
               "zone_id": getattr(p, "zone_id", None), "action": ev["action"], "object_type": ev.get("object_type"),
               "object_id": None if ev.get("object_id") is None else str(ev["object_id"]), "area": area,
               "area_corporation_id": None, "area_zone_id": None, "result": ev.get("result", "ok"),
               "client_hash": ev.get("client_hash"), "review_event_id": ev.get("review_event_id")}
        org = self.app.state.org
        if row["object_type"] == "review_item" and row["object_id"] and (not area or "label" not in details):
            area = area or self._item_area(row["object_id"])
            row["area"] = area
        if area:
            try:
                org.ensure(self.app.state.data.pool)
                z = org.zone_of(area)
                b = None
                if z is None or "label" not in details or "area_name" not in details:
                    b, _ = self.app.state.data.read(lambda s: s.bundle(area))
                    z = z or (org.zone_of(area, b) if b else None)
                row["area_zone_id"], row["area_corporation_id"] = z, org.corp_of(z)
                if b:
                    details.setdefault("area_name", short_area(b.get("name")))
                    lab = object_label(b, row["object_type"], row["object_id"], details.get("of"))
                    if lab:
                        details.setdefault("label", lab)
            except Exception:                                    # noqa: BLE001 - a label is a nicety, never a failure
                pass
        if not row["area_corporation_id"] and ev.get("object_corporation"):
            row["area_corporation_id"] = ev["object_corporation"]       # geo-admin: e.g. the corporation a city added
        row["details"] = clean(details)
        return row

    def _item_area(self, item_id):
        try:
            with self.app.state.data.pool.connection() as c:
                r = c.execute("select a.slug from review_items r join areas a on a.id = r.area_id where r.id = %s",
                              (int(item_id),)).fetchone()
            return r[0] if r else None
        except Exception:                                        # noqa: BLE001
            return None


def short_area(name):
    """'Ward 29, Coimbatore (v3)' -> 'Ward 29, Coimbatore' (as the app's area switcher)"""
    return re.sub(r"\s*\((?:v\d+|demo)\)\s*$", "", name or "").strip() or None


KIND_WORD = {"building": "Building", "asset": None, "unmapped": "Business without an outline"}


def object_label(b, kind, oid, of=None):
    """'Building on 8th Street' / 'Streetlight on 2nd Street' / 'Evidence photo of building on …'; never a register field"""
    if not kind or oid is None:
        return None
    if kind in ("building", "asset", "unmapped", "evidence_photo"):
        kk = of if kind == "evidence_photo" else kind
        coll = {"building": "buildings", "asset": "assets", "unmapped": "unmapped_businesses"}.get(kk)
        rec = next((x for x in b.get(coll, []) if str(x.get("id")) == str(oid)), None) if coll else None
        if not rec:
            return None
        word = ("Pole" if rec.get("type") == "pole" else "Streetlight") if kk == "asset" else KIND_WORD[kk]
        lab = f"{word} on {rec['street']}" if rec.get("street") else word
        return f"Evidence photo of {lab[0].lower()}{lab[1:]}" if kind == "evidence_photo" else lab
    if kind == "review_item":
        q = next((x for x in b.get("review_queue", []) if str(x.get("id")) == str(oid)), None)
        if not q:
            return f"Review item {oid}"
        word = "Building" if q.get("item_type") == "building" else (q.get("asset_cls") or "Pole or streetlight").capitalize()
        return f"{word} on {q['street']}" if q.get("street") else word
    if kind == "area":
        return short_area(b.get("name"))
    return None


# ------------------------------------------------------------------------------------------------ the middleware
class AuditMiddleware:
    """logs every request in ACTIONS (and every 403 / 429 anywhere) once, after its answer has gone out"""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        scope.setdefault("state", {})
        status = {"code": 500}

        async def send_(msg):
            if msg["type"] == "http.response.start":
                status["code"] = msg["status"]
            await send(msg)
        try:
            await self.app(scope, receive, send_)
        finally:
            try:
                for ev in build_events(scope, status["code"]):
                    scope["app"].state.audit.record(ev)
            except Exception as e:                               # noqa: BLE001
                log.error("audit: could not build a row (%s)", type(e).__name__)


def append(c, row, is_test=False):
    """extend the chain by one row (inside the caller's transaction): the lock, the last hash, the next id, the insert.
    `row` holds every COLS field except id. Used by the writer thread and by tools that record a system action (D71)."""
    c.execute("select pg_advisory_xact_lock(%s)", (LOCK_KEY,))
    last = c.execute("select row_hash from audit_events order by id desc limit 1").fetchone()
    row["id"] = c.execute("select nextval('audit_events_id_seq')").fetchone()[0]
    prev = last[0] if last else GENESIS
    h = row_hash(prev, row)
    from psycopg.types.json import Jsonb
    # is_test: a label outside the chain (migration 015), set when the row is written
    c.execute(f"insert into audit_events ({', '.join(COLS)}, prev_hash, row_hash, is_test) values "
              f"({', '.join(['%s'] * len(COLS))}, %s, %s, %s)",
              [Jsonb(row[k]) if k == "details" else row[k] for k in COLS] + [prev, h, bool(is_test)])
    return row["id"]


def result_of(code):
    return "ok" if code < 400 else "denied" if code in (403, 429) else "failed"


TEST_USER_PREFIX = "pytest."
TEST_HEADER = b"x-gc-test-run"
# D94: sample data made through the normal routes (e.g. the phone check's sample work orders): the X-GC-Sample header,
# an HMAC of the same secret key like the test marker, so a browser can't forge it. Rows made with it carry the sample
# label (work_orders.demo_set = SAMPLE_SET); the request's own audit row is written as usual, with sample_data: true.
SAMPLE_HEADER = b"x-gc-sample"
SAMPLE_SET = "D94 phone sample"


def is_sample_request(scope):
    import hmac as _h
    got = dict(scope.get("headers") or []).get(SAMPLE_HEADER)
    if not got:
        return False
    try:
        return _h.compare_digest(got.decode("ascii"), scope["app"].state.audit.address.sample_marker())
    except Exception:                                        # noqa: BLE001
        return False


def is_test_request(scope, p=None):
    """written by an automated test or a test user: a pytest.* user, the API test client, or the server's test-run marker"""
    import hmac as _h
    if p is not None and (getattr(p, "username", None) or "").startswith(TEST_USER_PREFIX):
        return True
    client = scope.get("client")
    if client and client[0] == "testclient":
        return True
    got = dict(scope.get("headers") or []).get(TEST_HEADER)
    if got:
        try:
            return _h.compare_digest(got.decode("ascii"), scope["app"].state.audit.address.test_marker())
        except Exception:                                        # noqa: BLE001
            return False
    return False


COPILOT_HEADER = b"x-gc-copilot"


def copilot_mark(scope, p):
    """D90: a request the assistant sent for this user (copilot_tools.Inner): its genuine signed header adds
    {via: copilot, confirmed_by: <user name>} for an action the person confirmed; a forged or foreign one adds nothing"""
    got = dict(scope.get("headers") or []).get(COPILOT_HEADER)
    if not got or p is None or getattr(p, "id", None) is None:
        return {}
    try:
        from .copilot_tools import verify_header
        v = verify_header(scope["app"], got.decode("ascii"), p.id)
    except Exception:                                            # noqa: BLE001
        return {}
    if not v:
        return {}
    return {"via": "copilot", **({"confirmed_by": p.username, "copilot_action": v["action"]} if v["confirmed"] else {})}


# D74 / D75: the only rows a demo session writes: its start, and once (at most) the demo photo limit
DEMO_LOGGED = ("auth.demo", "demo.photo_cap")


def build_events(scope, code):
    """the request's own row (unless skipped) and the rows added with `also`"""
    out = []
    ev = build_event(scope, code)
    if ev:
        out.append(ev)
    st = scope.get("state") or {}
    p = st.get("principal")
    if p is None or getattr(p, "role", None) == "offline" or getattr(p, "demo", False):
        return out
    app = scope["app"]
    client = scope.get("client")
    cp = copilot_mark(scope, p)
    for kw in st.get("audit_more") or []:
        kw = {**dict(kw), **cp}
        out.append({"action": kw.pop("action"), "who": p, "result": kw.pop("result", None) or result_of(code),
                    "object_type": kw.pop("object_type", None), "object_id": kw.pop("object_id", None),
                    "area": kw.pop("area", None), "review_event_id": None,
                    "client_hash": app.state.audit.address.hash(client[0] if client else None),
                    "object_corporation": None, "details": kw, "is_test": is_test_request(scope, p)})
    return out


def build_event(scope, code):
    st = scope.get("state") or {}
    if st.get("audit_skip") or scope.get("method") in ("HEAD", "OPTIONS"):
        return None
    route = scope.get("route")
    path = getattr(route, "path", None)
    method = scope["method"]
    extra = dict(st.get("audit") or {})
    spec = ACTIONS.get((method, path))
    p = extra.pop("who", None) or st.get("principal")
    if p is not None and getattr(p, "role", None) == "offline":
        return None                                              # database down: nobody is signed in, nothing to write
    if getattr(p, "demo", False) and extra.get("action", (spec or (None,))[0]) not in DEMO_LOGGED:
        return None                                              # D74: a demo session is logged once, when it starts
    if spec is None:
        if code != 403 or p is None:
            return None
        spec = ("access", None, None)
        extra.setdefault("attempt", ATTEMPT.get(path or "", f"{method} {path or scope.get('path')}"))
        extra.setdefault("route", f"{method} {path}")
    action, otype, id_param = spec
    if action == "report.download":
        extra.setdefault("format", REPORT_FORMAT.get((path or "").rsplit("/", 1)[-1]))
        if "street" not in extra:
            from urllib.parse import parse_qs
            st_q = parse_qs((scope.get("query_string") or b"").decode("latin-1")).get("street")
            if st_q:
                extra["street"] = st_q[0]
    if p is None and action != "auth.login":
        return None                                              # signed out (401): no person to trace
    extra.update(copilot_mark(scope, p))                         # D90: "via copilot, confirmed by <user>"
    pp = scope.get("path_params") or {}
    area = extra.pop("area", None) or next((pp[k] for k in AREA_PARAMS if pp.get(k)), None)
    app = scope["app"]
    client = scope.get("client")
    ev = {"action": extra.pop("action", action), "who": p, "result": extra.pop("result", None) or result_of(code),
          "object_type": extra.pop("object_type", otype),
          "object_id": extra.pop("object_id", pp.get(id_param) if id_param else None),
          "area": area, "review_event_id": extra.pop("review_event_id", None),
          "client_hash": app.state.audit.address.hash(client[0] if client else None),
          "object_corporation": extra.pop("object_corporation", None), "details": extra,
          "is_test": is_test_request(scope, p)}
    if code >= 400:
        ev["details"].setdefault("status", code)
    return ev


# ------------------------------------------------------------------------------------------------ verify
def verify(conn, table="audit_events", batch=2000):
    """recompute the chain in id order: {intact, checked, first_broken: {id, at, why} | None, last_hash}"""
    from psycopg import sql
    if not re.fullmatch(r"[a-z_][a-z0-9_]*", table):
        raise ValueError("bad table name")
    q = sql.SQL("select {cols}, prev_hash, row_hash from {t} where id > %s order by id limit %s").format(
        cols=sql.SQL(", ").join(sql.Identifier(c) for c in COLS), t=sql.Identifier(table))
    prev, last_id, n = GENESIS, -1, 0
    while True:
        rows = conn.execute(q, (last_id, batch)).fetchall()
        if not rows:
            break
        for r in rows:
            row = dict(zip(COLS, r[:len(COLS)]))
            stored_prev, stored = r[-2], r[-1]
            n += 1
            why = None
            if stored_prev != prev:
                why = "the row before it was removed or changed (its link to the previous row doesn't match)"
            elif row_hash(prev, row) != stored:
                why = "its content was changed after it was written (its hash doesn't match)"
            if why:
                return {"intact": False, "checked": n, "first_broken": {"id": row["id"], "at": iso(row["at"]), "why": why},
                        "last_hash": prev}
            prev, last_id = stored, row["id"]
    return {"intact": True, "checked": n, "first_broken": None, "last_hash": prev}


# ------------------------------------------------------------------------------------------------ plain words
# what a refused action was trying to do (the row ends "— refused")
TRY = {"object.open": "tried to open", "review.decide": "tried to decide on", "review.undo": "tried to undo a decision on",
       "review.assign": "tried to assign", "report.download": "tried to download the {fmt} report of",
       "analyse.preview": "tried to preview a street to analyse", "analyse.start": "tried to start an analysis",
       "analyse.approve": "tried to approve an analysis over the cost cap", "analyse.cancel": "tried to cancel an analysis",
       "analyse.retry": "tried to retry an analysis", "analyse.remove": "tried to remove an analysis from the list",
       "analyse.clear_test": "tried to clear test analyses", "area.delete": "tried to delete the area",
       "settings.area_zone": "tried to move an area to another zone", "settings.user_create": "tried to create a user",
       "settings.user_change": "tried to change a user", "settings.street_name": "tried to change a street's display name",
       "audit.export": "tried to export the audit log", "audit.verify": "tried to check the audit log's integrity",
       "workorder.create": "tried to create a work order for", "workorder.bulk_create": "tried to create work orders in",
       "workorder.assign": "tried to assign", "workorder.visit": "tried to record the field visit for",
       "practice.create": "tried to make a Practice visit",
       "workorder.status": "tried to change the status of", "workorder.due": "tried to change the due date of",
       "workorder.route": "tried to send to a zone:",
       "workorder.photo": "tried to open the field photo of", "workorder.notices_draft": "tried to draft notices",
       "workorder.notices_export": "tried to download the notice list",
       "demo.photo": "tried to ask for a demo photo (only a demo session does)",
       "gis.read": "tried to read the GIS link", "gis.download": "tried to download the GeoPackage of",
       "gis.key_create": "tried to create a GIS access key", "gis.key_revoke": "tried to revoke a GIS access key"}
WO_STATUS = {"notice_drafted": "drafted the notice for", "fixed": "marked fixed", "closed": "closed",
             "no_issue": "closed (no issue found)"}
FIELD_WORD = {"confirmed": "yes", "not_found": "no", "unsure": "not sure", "different": "different"}   # D75
REPORT_FORMAT = {"report.pdf": "PDF", "report.xlsx": "Excel", "report.geojson": "GeoJSON", "report.shp.zip": "Shapefile"}


def sentence(r):
    """'north.zonal approved: Building on 8th Street, Ganapathy, Ward 29, Coimbatore'"""
    d = r.get("details") or {}
    who = r.get("user_name") or ("unknown user name" if r["action"] == "auth.login" else "someone")
    a, res = r["action"], r["result"]
    obj = d.get("label") or (f"{r['object_type'].replace('_', ' ')} {r['object_id']}" if r.get("object_type") and r.get("object_id") else None)
    if r.get("object_type") == "review_item" and r.get("object_id"):
        obj = f"review item {r['object_id']}" + (f" ({d['label']})" if d.get("label") else "")
    if a.startswith("analyse.") and d.get("street"):
        obj = d["street"]
    where = d.get("area_name") or r.get("area")
    target = ", ".join(x for x in (obj, where) if x) if (obj or where) else ""
    if a == "auth.login":
        return {"ok": f"{who} signed in", "failed": f"Sign-in failed for {who}",
                "denied": f"Sign-in refused for {who}: too many failed tries"}[res]
    fmt = d.get("format", "")
    if a == "report.download" and d.get("street"):
        target = f"{d['street']}, {where}" if where else d["street"]
    if a == "access":
        verb = f"tried to {d.get('attempt', 'do something')}"
    elif res == "denied" and a in TRY:
        verb = TRY[a].format(fmt=fmt).replace("  ", " ")
    elif a == "review.decide":
        verb = DECISION.get(d.get("decision"), "decided")
    elif a == "review.assign":
        verb = f"assigned to {d['assigned_to']}" if d.get("assigned_to") else "cleared the assignment of"
    elif a == "report.download":
        verb = f"downloaded the {fmt} report of".replace("  ", " ")
    elif a == "workorder.assign":
        verb = f"assigned to {d['assigned_to']}" if d.get("assigned_to") else "cleared the assignment of"
        if d.get("assigned_to") and d.get("reassigned_from"):
            verb = f"re-assigned from {d['reassigned_from']} to {d['assigned_to']}"
    elif a == "workorder.route":
        z = d.get("zone_name")
        verb = (f"sent to {z} zone (was {d['from_zone']} zone)" if d.get("from_zone") else f"sent to {z} zone") if z \
            else "sent to a zone"
    elif a == "system.note":
        verb = d.get("text") or "noted a change"
        target = ""
    elif a == "workorder.escalate":                             # D82: the deadline check (actor "system")
        verb = (f"sent a reminder to {d.get('to', 'the field officer')}" if d.get("step") == 1
                else f"escalated to {d.get('to', '—')}") + (f" ({d['days_late']} days late, rule: {d['rule']})" if d.get("days_late") else "")
    elif a == "settings.due_days":
        ch = d.get("changed") or {}
        verb = "changed the default due days" + (f" ({'; '.join(f'{k.replace(chr(95), chr(32))} {v} days' for k, v in ch.items())})" if ch else "")
        target = ""
    elif a == "settings.escalation":                            # D83
        ch = (d.get("changed") or {}).get("steps")
        verb = "changed the escalation steps" + (f" (days late: {ch})" if ch else "")
        target = ""
    elif a == "workorder.status":
        verb = WO_STATUS.get(d.get("to"), "changed the status of")
    elif a == "workorder.visit":
        res_word = f" ({FIELD_WORD.get(d['field_result'], d['field_result'].replace('_', ' '))})" if d.get("field_result") else ""
        verb = f"recorded the field visit{res_word} for"
        if "onsite" in d:                                       # D75: the on-site rule's verdict
            target_tail = (f" — answered on site ({d['onsite_m']} m)" if str(d["onsite"]) == "True"
                           else f" — answered off site ({d['onsite_m']} m away)" if d.get("onsite_m") is not None
                           else " — answered off site (no location)")
            d = {**d, "_tail": target_tail}
    elif a == "workorder.bulk_create":
        n = d.get("count", 0)
        verb = f"created {n} work order{'' if n == 1 else 's'} in"
    elif a == "workorder.notices_draft":
        n = d.get("count", 0)
        verb = f"drafted {n} notice{'' if n == 1 else 's'}"
        target = f"{d['zone_name']} zone" if d.get("zone_name") else target
    elif a == "workorder.notices_export":
        verb = f"downloaded the notice list ({d.get('format', '')})"
        target = f"{d['zone_name']} zone" if d.get("zone_name") else target
    elif a == "audit.mark_test":
        verb = f"marked {d.get('rows_marked', '?')} audit rows as test (trigger paused for one statement)"
        target = ""
    elif a == "auth.demo":
        verb = f"started a demo session (read only, {d['view']} view)" if d.get("view") else VERB[a]
    elif a == "request.decide":
        verb = {"approved": "approved the analysis request for", "declined": "declined the analysis request for"}.get(
            d.get("decision"), "decided on the analysis request for")
    elif a == "workorder.ward":
        verb = f"confirmed {d['ward']} for" if d.get("ward") else VERB[a]
        if d.get("bulk"):
            d = {**d, "_tail": f" (one of {d['bulk']} confirmed together)"}
    elif a == "gis.read":
        verb = (f"read the GIS link (OGC API – Features) with the GIS key {d['key_prefix']}…" if d.get("key_prefix")
                else "read the GIS link (OGC API – Features), signed in") + " — first read this hour; later reads this hour are not logged"
        target = ""
    elif a == "gis.key_create":
        verb = f"created a GIS access key {d.get('key_prefix', '')}… (read only, expires {d.get('expires', '?')})"
        target = ""
    elif a == "gis.key_revoke":
        verb = f"revoked the GIS access key {d.get('key_prefix', '')}…"
        target = ""
    elif a == "gis.download":
        verb = f"downloaded the GeoPackage ({d.get('via', '')}) of"
    elif a == "demo.photo_cap":
        verb = ("reached the demo photo limit for one session; further photos show “Demo photo limit reached”"
                if d.get("cap") == "session" else
                "reached the demo photo limit for the day (all demo sessions); further photos show “Demo photo limit reached”")
        target = ""
    elif a in ("settings.zone_add", "settings.zone_rename", "settings.zone_delete") and d.get("zone_name"):
        verb = (f"renamed a zone to {d['zone_name']}" + (f" (was {d['from_name']})" if d.get("from_name") else "")
                if a == "settings.zone_rename" else f"deleted the zone {d['zone_name']}"
                if a == "settings.zone_delete" else f"added the zone {d['zone_name']}")
        target = ""
    elif a == "settings.user_change":
        verb = f"changed the user ({', '.join(d.get('changed') or []) or 'no change'})"
    else:
        verb = VERB.get(a) or a
    if a == "settings.area_zone" and d.get("zone_name"):
        target = f"{target} → {d['zone_name']} zone" if target else f"→ {d['zone_name']} zone"
    if a in ("settings.user_create", "settings.user_change") and d.get("target_user"):
        target = d["target_user"]
    s = f"{who} {verb}" + (f": {target}" if target else "") + d.get("_tail", "")
    if d.get("via") == "copilot":                               # D90: an action asked of the assistant
        s += f" — via copilot, confirmed by {d.get('confirmed_by') or who}" if d.get("confirmed_by") else " — via copilot"
    if res == "denied":
        s += " — refused"
    elif res == "failed":
        s += " — failed"
    return s
