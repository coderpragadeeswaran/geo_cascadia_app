"""D71: work orders and the Revenue notice list, modelled on how a Tamil Nadu city corporation (e.g. CCMC) works:
the system finds a likely issue -> an officer creates a work order for a department -> a Field user verifies it on site
(result + note + photo) -> the Revenue section drafts a notice / Electrical marks it fixed -> closed. The owner may object
within 15 days of the notice (the notice list shows that date). Departments: data/org/departments.json (editable; the
names are to be confirmed with the corporation).

Statuses: open -> zone -> assigned -> visited -> notice_drafted (Revenue) | fixed (Electrical) -> closed; no_issue =
closed without action (from open / zone / assigned / visited). "Overdue" is shown, never stored: past the due date (India
time) and not closed / no issue found. One OPEN work order per object (a partial unique index in migration 016).

D72, the chain of a real corporation: Head office sends an order to a ZONE ("zone" = with the zonal office; "open" only
while it waits for a zone, i.e. its area is still "Unassigned"); that zone's zonal office assigns it to one of ITS Field
staff, and only to one whose department is the order's department (Revenue / Electrical / Town Planning). Head office
never assigns a person, but sees who it went to; every re-route and re-assignment is an event and an audit row.

Who may do what (auth.POLICY + the checks here): Head office any zone of its corporation, Zonal office its own zone:
create (one, or in bulk with a preview), assign to a Field user of the order's zone, change the due date, draft notices,
mark fixed / closed / no issue found, the notice list and its exports. Field: only the orders assigned to it; records the
visit (result, note, photo required; GPS optional). Every action writes an audit row (audit.ACTIONS, D70); the order's
own timeline is work_order_events. Owner names are never read or shown (the notice list has none).
"""
import io
import json
import math
import os
import threading
import time
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional

import psycopg
from fastapi import APIRouter, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from . import audit, auth, autoroute, deadlines, fieldphoto, lighting, minimap, proofcheck, storage

router = APIRouter(tags=["workorders"])
IST = timezone(timedelta(hours=5, minutes=30))
LOCK_KEY = 707101                      # pg_advisory_xact_lock: one writer at a time takes the next number
STATUS_LABEL = {"open": "Waiting for a zone", "zone": "With zone office", "assigned": "Assigned", "visited": "Visited",
                "notice_drafted": "Notice drafted", "fixed": "Fixed", "closed": "Closed", "no_issue": "No issue found"}
STATUSES = list(STATUS_LABEL)
CLOSED = ("closed", "no_issue")
RESULT_LABEL = {"confirmed": "Confirmed", "not_found": "Not found", "unsure": "Not sure",
                "different": "Different from the finding"}
# D75: the Field app answers Yes / No / Not sure; "different" (D72's third answer) stays readable on older visits
FIELD_ANSWERS = ("confirmed", "not_found", "unsure")
# D75: the on-site rule, the ONE place this distance is set: an answer given with the phone's location within ONSITE_M
# metres of the object (a building's outline, a pole's point, any part of a dark stretch) is "Answered on site";
# farther, or with no location (refused, switched off, plain http), it is "Answered off site" and still saved.
ONSITE_M = 50.0
ONSITE_LABEL = {True: "Answered on site", False: "Answered off site"}
# D72: the quick choices behind "Different" (the Field app's step 2)
DIFF_LABEL = {"more_floors": "more floors", "shop_to_house": "now a house (was a shop)",
              "house_to_shop": "now a shop (was a house)", "bigger": "bigger building", "other": "other"}
KIND_LABEL = {"not_in_register": "Not in the property register", "extra_floor": "More floors than recorded",
              "use_change": "Used differently than recorded", "bigger_area": "Bigger than the recorded area",
              "wrong_pin": "Register pin in the wrong place", "asset_not_in_register": "Not in the asset register",
              "dark_stretch": "Possible dark stretch", "practice": "Practice visit"}
# a building's findings in the order a work order names them (kind = the first)
DISC_KIND = [("extra_floor", "extra_floor"), ("use_change", "use_change"), ("area_understated", "bigger_area"),
             ("location_shift", "wrong_pin")]
PRIORITIES = ("High", "Medium", "Low")
EVENT_WORDS = {"created": "Created", "sent_to_zone": "Sent to zone", "assigned": "Assigned", "unassigned": "Assignment cleared",
               "visited": "Field visit recorded",
               "notice_drafted": "Notice drafted", "fixed": "Marked fixed", "closed": "Closed", "no_issue": "Closed: no issue found",
               "due_changed": "Due date changed", "escalated": "Escalated", "reminded": "Reminder sent",
               # D84: proof of visit
               "photo_checked": "Photo checked", "photo_approved": "Visit approved", "sent_back": "Sent back: visit again",
               # D85: the citizen self-check link
               "owner_link_sent": "Owner asked (self-check link)", "owner_opened": "Owner opened the link",
               "owner_confirmed": "Owner confirmed", "owner_disputed": "Owner disputed",
               "owner_link_revoked": "Owner link cancelled",
               # D5: a person picked the ward of a border finding (D74)
               "ward_confirmed": "Ward confirmed"}
NOTICE_HEADER = "Draft — for officer review. Register: sample data (no real register provided)."
SAMPLE_NOTE = "Sample data - no street analysis for this zone yet"
# D94: orders made through the normal routes as sample data for the phone check (audit.SAMPLE_SET)
SAMPLE_NOTE_PHONE = "Sample data - made to test the phone screens"


def sample_note(demo_set):
    """the one quiet sample line of an order (None = a real order)"""
    if not demo_set:
        return None
    return SAMPLE_NOTE_PHONE if demo_set == audit.SAMPLE_SET else SAMPLE_NOTE
# D84: the Field helper's "Use" answer
FIELD_USE = {"shop": "a shop", "house": "a house", "mixed": "mixed (shop + house)", "other": "other use"}
USE_WORD = {"commercial": "shop / business", "residential": "house", "mixed": "mixed use", "institutional": "institution",
            "industrial": "industrial", "under_construction": "under construction", "other": "other use"}


def today():
    return datetime.now(IST).date()


# ------------------------------------------------------------------------------------------------ departments
class Departments:
    """data/org/departments.json, re-read when the file changes"""

    def __init__(self, data_dir):
        self.path = os.path.join(data_dir, "org", "departments.json")
        self._stamp, self._doc, self._lock = None, None, threading.Lock()

    def doc(self):
        stamp = os.path.getmtime(self.path)
        with self._lock:
            if stamp != self._stamp:
                with open(self.path, encoding="utf-8") as f:
                    self._doc, self._stamp = json.load(f), stamp
            return self._doc

    def all(self):
        return self.doc()["departments"]

    def get(self, dept_id):
        return next((d for d in self.all() if d["id"] == dept_id), None)

    def default_for(self, kind):
        return next((d for d in self.all() if kind in d["kinds"] and not d.get("optional")), None)

    def name(self, dept_id):
        return (self.get(dept_id) or {}).get("name", dept_id)


def depts(request):
    st = request.app.state
    if not hasattr(st, "departments"):
        st.departments = Departments(st.settings.data_dir)
    return st.departments


# ------------------------------------------------------------------------------------------------ helpers
def _pool(request):
    D = request.app.state.data
    if not D.db_online or D.pool is None:
        from .store import OfflineError
        raise OfflineError("The database is not reachable: work orders can't be read or changed right now.")
    return D.pool


def zone_letter(org, zone_id):
    return ((org.zones.get(zone_id) or {}).get("name") or "U")[:1].upper()


def can_zone(request, p, zone_id):
    org = request.app.state.org
    if p.role == "head":
        return org.corp_of(zone_id) == p.corporation_id
    if p.role == "zonal":
        return zone_id == p.zone_id
    return False


def scope_sql(p):
    """the orders this user may see"""
    if p.role == "head":
        return "w.corporation_id = %(corp)s", {"corp": p.corporation_id}
    if p.role == "zonal":
        return "w.zone_id = %(zone)s", {"zone": p.zone_id}
    if p.role == "field":
        return "w.assigned_to = %(uid)s", {"uid": p.id}
    raise auth.forbidden("your role can't see work orders.")


def is_test(request, p):
    return audit.is_test_request(request.scope, p)


SELECT = """select w.*, ua.name as assigned_name, ua.title as assigned_title, ua.username as assigned_username,
                   ua.department as assigned_department, uc.name as created_name, uv.name as visited_name,
                   ub.name as assigned_by_name, uz.name as zone_assigned_by_name, wd.number as ward_number,
                   uwc.name as ward_confirmed_by_name, upr.name as proof_reviewed_name
            from work_orders w left join users ua on ua.id = w.assigned_to left join users uc on uc.id = w.created_by
            left join users uv on uv.id = w.visited_by left join users ub on ub.id = w.assigned_by
            left join users uz on uz.id = w.zone_assigned_by left join wards wd on wd.id = w.ward_id
            left join users uwc on uwc.id = w.ward_confirmed_by
            left join users upr on upr.id = w.proof_reviewed_by"""


def overdue(r, on=None):
    return r["status"] not in CLOSED and r["due_date"] is not None and r["due_date"] < (on or today())


def public(request, r, on=None):
    """one work order as the API answers it (no storage path, no owner names)"""
    org = request.app.state.org
    D = depts(request)
    iso = lambda v: v.isoformat() if v is not None else None
    return {
        "id": r["id"], "number": r["number"], "corporation_id": r["corporation_id"],
        "corporation_name": (org.corps.get(r["corporation_id"]) or {}).get("name"),
        "zone_id": r["zone_id"], "zone_name": (org.zones.get(r["zone_id"]) or {}).get("name"),
        "area": r["area_slug"], "department": r["department"], "department_name": D.name(r["department"]),
        "kind": r["kind"], "kind_label": KIND_LABEL.get(r["kind"], r["kind"]), "findings": list(r["findings"] or []),
        "object_type": r["object_type"], "object_id": r["object_id"], "street": r["street"], "lat": r["lat"], "lon": r["lon"],
        "title": r["title"], "priority": r["priority"], "priority_source": r["priority_source"],
        # D98 (P9): a Practice visit has no due date to show: no due chip, never "overdue"
        "status": r["status"], "status_label": STATUS_LABEL[r["status"]], "overdue": overdue(r, on) and not r.get("practice"),
        "due": None if r.get("practice") else deadlines.due_state(r, on),   # D82: On track / Due soon / N days late
        "created_by": r["created_name"], "created_at": iso(r["created_at"]),
        "assigned_to": ({"id": r["assigned_to"], "name": r["assigned_name"], "title": r["assigned_title"],
                         "department": r.get("assigned_department")} if r["assigned_to"] else None),
        "assigned_at": iso(r["assigned_at"]), "assigned_by": r.get("assigned_by_name"),
        "zone_assigned_by": r.get("zone_assigned_by_name"), "zone_assigned_at": iso(r.get("zone_assigned_at")),
        "due_date": iso(r["due_date"]),
        "field_result": r["field_result"], "field_result_label": RESULT_LABEL.get(r["field_result"]),
        "field_details": r.get("field_details"), "field_details_text": details_text(r.get("field_details")),
        "question": question(r),
        "field_note": r["field_note"], "has_photo": bool(r["field_photo"]), "visited_by": r["visited_name"],
        # D75: the on-site rule (ONSITE_M), decided by the server when the answer arrived
        "onsite": r.get("onsite"), "onsite_m": (round(r["onsite_m"]) if r.get("onsite_m") is not None else None),
        "onsite_label": ONSITE_LABEL.get(r.get("onsite")) if r["field_result"] else None,
        "onsite_rule_m": round(ONSITE_M),
        "photo_taken_at": iso(r.get("photo_taken_at")),
        "proof": proofcheck.public(r),                        # D84: GPS gate + the local photo check + its review
        # D84 (Fix 3): orders made for the zone scorecard on map buildings, in zones with no street analysis yet
        "sample_note": sample_note(r.get("demo_set")),
        # D94: a Practice visit (practice.py): the real steps at the phone's location, never a real work order
        "practice": bool(r.get("practice")),
        "visited_at": iso(r["visited_at"]),
        "gps": ({"lat": r["gps_lat"], "lon": r["gps_lon"], "accuracy_m": r["gps_accuracy_m"]} if r["gps_lat"] is not None else None),
        "notice_no": r["notice_no"], "notice_date": iso(r["notice_date"]), "objection_due": iso(r["objection_due"]),
        "closed_at": iso(r["closed_at"]), "updated_at": iso(r["updated_at"]), "demo": r["demo"],
        "check": what_to_check(r),
        # geo-admin: the finding's ward, how the order was routed ("auto: Ward 29 · Revenue"), or why it needs a person
        "ward_id": r.get("ward_id"), "ward_number": r.get("ward_number"),
        "ward_name": f"Ward {r['ward_number']}" if r.get("ward_number") else None,
        "route_rule": r.get("route_rule"), "auto": (r.get("route_rule") or "").startswith("auto:"),
        "needs_person": r.get("needs_person") if r["status"] in ("open", "zone") and not r["assigned_to"] else None,
        # D74: the ward border rule: the wards a person chooses between (one click), or who confirmed it
        "confirm_ward": confirm_public(r),
        "ward_confirmed_by": r.get("ward_confirmed_by_name"), "ward_confirmed_at": iso(r.get("ward_confirmed_at")),
    }


def confirm_public(r):
    """D74: {"kind", "text", "wards": [{"id", "number", "name"}]} while the order waits for its ward to be confirmed"""
    if not r.get("confirm_kind") or r.get("ward_confirmed_at") or r["status"] not in ("open", "zone") or r["assigned_to"]:
        return None
    wards = [{"id": w, "number": autoroute.ward_no(w), "name": f"Ward {autoroute.ward_no(w)}"} for w in (r.get("confirm_wards") or [])]
    nums = [w["number"] for w in wards]
    text = (f"On the Ward {nums[0]} / Ward {nums[1]} border — confirm ward" if r["confirm_kind"] == "border" and len(nums) == 2
            else "Approximate position — confirm ward")
    return {"kind": r["confirm_kind"], "text": text, "wards": wards}


def question(r):
    """D72: the one question the Field app asks, in plain words (its answers: Yes / Not there / Different)"""
    if r["object_type"] == "building":
        return "Is this building here?"
    if r["object_type"] == "asset":
        return "Is this pole here?" if (r["title"] or "").startswith("Pole") else "Is this streetlight here?"
    return "Is this stretch dark at night?"


def details_text(d):
    """'3 floors (1 more); now a shop (was a house); note: …' — the Different choices in plain words"""
    if not d:
        return None
    out = []
    if d.get("floors"):
        out.append(f"{d['floors']} floor{'s' if d['floors'] != 1 else ''} seen")
    for k in ("shop_to_house", "house_to_shop", "bigger"):
        if d.get(k):
            out.append(DIFF_LABEL[k])
    if d.get("use") in FIELD_USE:
        out.append(f"used as {FIELD_USE[d['use']]}")
    if d.get("other"):
        out.append(f"other: {d['other']}")
    if d.get("reason"):
        out.append(f"couldn't find it: {d['reason']}")
    return "; ".join(out) or None


def what_to_check(r):
    """the field person's instruction, in plain words, from the order's own facts (no register owner, no ids)"""
    k = r["kind"]
    if k == "practice":                                       # D94
        return "Practice only: do every step at this spot. Nothing is sent to the register or counted."
    if k == "not_in_register":
        return "Is there a building here that is not in the property register? Note what it is used for and how many floors it has."
    if k == "extra_floor":
        return "Count the floors from the street. Does it have more floors than the register says?"
    if k == "use_change":
        return "What is the building used for now (house, shop, office…)? Does it differ from the register?"
    if k == "bigger_area":
        return "Is the building bigger than recorded (an extension, a new block, a built-over yard)?"
    if k == "wrong_pin":
        return "Is the register's location for this property wrong? Check that this is the building the record means."
    if k == "asset_not_in_register":
        what = "pole" if "Pole" in (r["title"] or "") else "streetlight"
        return f"Is there a {what} here that is not in the asset register? Note its number plate if it has one."
    if k == "dark_stretch":
        return "Walk this stretch after dark: are lamps missing or not working? Note the pole numbers of the dark ones."
    return "Check the finding on site."


def label_of(r):
    obj = {"building": "Building", "asset": "Pole or streetlight", "dark_stretch": "Dark stretch"}.get(r["object_type"], "Object")
    if r["object_type"] == "asset" and r.get("title"):
        obj = "Pole" if r["title"].startswith("Pole") else "Streetlight"
    return f"{r['number']} ({obj} on {r['street']})" if r.get("street") else r["number"]


def _row(c, wid):
    return c.cursor(row_factory=dict_row).execute(SELECT + " where w.id = %s", (wid,)).fetchone()


def need_wo(request, wid, field_ok=True):
    """the order must exist (404) and be the user's: Head office its corporation, Zonal office its zone, Field assigned to
    it. Notes the order on this request's audit row first, so a refusal is logged with what was tried."""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        r = _row(c, wid)
    if not r:
        raise HTTPException(404, f"work order {wid} not found")
    audit.note(request, area=r["area_slug"], object_type="work_order", object_id=str(r["id"]), label=label_of(r))
    if p.role == "field":
        if not field_ok or r["assigned_to"] != p.id:
            raise auth.forbidden("This work order is not assigned to you.")
    elif not can_zone(request, p, r["zone_id"]):
        raise auth.forbidden("This work order is outside your " + ("corporation." if p.role == "head" else "zone."))
    return p, r


def event(c, wid, p, action, frm, to, **details):
    eid = c.execute("""insert into work_order_events (work_order_id, user_id, user_name, action, from_status, to_status, details)
                       values (%s, %s, %s, %s, %s, %s, %s) returning id""",
                    (wid, getattr(p, "id", None), getattr(p, "name", None) or getattr(p, "username", None)
                     or ("automatic (ward + department)" if details.get("rule") else "system"), action, frm,
                     to, Jsonb(audit.clean(details)))).fetchone()[0]
    deadlines.on_event(c, wid, eid, action, details)          # D82: "assigned to you", "field visit done"
    return eid


# ------------------------------------------------------------------------------------------------ the object -> an order
def _attr(b, k):
    return ((b.get("attributes") or {}).get(k) or {})


def review_priority(bundle, item_type, ref_id):
    ps = [q["priority"] for q in bundle["review_queue"] if q["item_type"] == item_type and q.get("ref_id") == ref_id
          and q.get("priority") is not None]
    return min(ps) if ps else None


def prio_word(p):
    """review priority 1-2 -> High, 3-4 -> Medium, 5-6 -> Low (the review queue's own order, match.py PRI)"""
    return "High" if p <= 2 else "Medium" if p <= 4 else "Low"


def resolve(store, bundle, object_type, object_id):
    """what an order for this object says: kind, every finding, title, priority (and where it came from), place.
    422 when the object has nothing to act on."""
    if object_type == "building":
        b = next((x for x in bundle["buildings"] if x["id"] == object_id), None)
        if b is None:
            raise HTTPException(404, f"building {object_id!r} not found in this area")
        reg = b.get("register") or {}
        use, fl = _attr(b, "use").get("value"), _attr(b, "floors").get("value")
        if b.get("match_status") == "no_record":
            kinds = ["not_in_register"]
            seen = ", ".join(x for x in (USE_WORD.get(use), f"{fl} floor{'s' if fl != 1 else ''} seen" if fl else None) if x)
            parts = ["Building not in the property register" + (f" ({seen})" if seen else "")]
        elif b.get("match_status") == "discrepancy":
            ds = set(b.get("discrepancies") or [])
            kinds = [k for d, k in DISC_KIND if d in ds]
            if not kinds:
                raise HTTPException(422, "This building differs from the register in no way a work order covers.")
            parts = []
            for k in kinds:
                if k == "extra_floor":
                    parts.append(f"{fl or 'more'} floors seen, {reg.get('record_floors') or 'fewer'} in the register")
                elif k == "use_change":
                    parts.append(f"used as {USE_WORD.get(use, use or 'another use')}, register says "
                                 f"{USE_WORD.get(reg.get('record_use'), reg.get('record_use') or 'another use')}")
                elif k == "bigger_area":
                    a = (b.get("footprint") or {}).get("area_m2")
                    parts.append(f"outline about {round(a)} m², register {round(reg['record_area_m2'])} m²"
                                 if a and reg.get("record_area_m2") else "bigger than the recorded area")
                elif k == "wrong_pin":
                    d = reg.get("record_dist_m")
                    parts.append(f"register pin about {round(d)} m from the building" if d else "register pin in the wrong place")
        else:
            raise HTTPException(422, "This building matches the register: there is nothing to act on.")
        title = "; ".join(parts)
        rp = review_priority(bundle, "building", object_id)
        if rp is not None:
            prio, src = prio_word(rp), f"review priority {rp}"
        else:
            sev = b.get("severity")
            prio, src = {"high": "High", "medium": "Medium"}.get(sev, "Low"), "severity"
        return {"kinds": kinds, "title": title[:1].upper() + title[1:], "priority": prio, "priority_source": src,
                "street": b.get("street"), "lat": b["lat"], "lon": b["lon"]}
    if object_type == "asset":
        a = next((x for x in bundle["assets"] if x["id"] == object_id), None)
        if a is None:
            raise HTTPException(404, f"pole or streetlight {object_id!r} not found in this area")
        if (a.get("register") or {}).get("status") != "unrecorded_asset":
            raise HTTPException(422, "This pole or streetlight is not a 'not in the register' finding: nothing to act on.")
        what = "Pole" if a["type"] == "pole" else "Streetlight"
        rp = review_priority(bundle, "asset", object_id)
        prio, src = (prio_word(rp), f"review priority {rp}") if rp is not None else ("Low", "no review item")
        return {"kinds": ["asset_not_in_register"], "title": f"{what} not in the asset register", "priority": prio,
                "priority_source": src, "street": a.get("street"), "lat": a["lat"], "lon": a["lon"]}
    if object_type == "dark_stretch":
        g = next((x for x in bundle["streetlight_gaps"] if x["id"] == object_id), None)
        if g is None:
            raise HTTPException(404, f"dark stretch {object_id!r} not found in this area")
        pr = lighting.for_area(store, bundle)
        lv = ((pr.get("rows") or {}).get(object_id) or {}).get("level") if pr.get("available") else None
        prio, src = (lv.capitalize(), "lighting priority") if lv else ("Medium", "lighting priority not available")
        disp = (bundle.get("gap_display") or {}).get(object_id) or {}
        length = disp.get("along_road_m") or g["length_m"]
        why = "poles, but no streetlight seen" if g.get("gap_type", "").startswith("poles present") else "no pole or streetlight seen"
        path = disp.get("path") or [[g["start"][1], g["start"][0]], [g["end"][1], g["end"][0]]]
        mid = path[len(path) // 2]
        return {"kinds": ["dark_stretch"], "title": f"Possible dark stretch, {round(length)} m: {why}", "priority": prio,
                "priority_source": src, "street": g.get("street"), "lat": mid[1], "lon": mid[0]}
    raise HTTPException(422, "object_type must be building, asset or dark_stretch")


def choose_department(D, kinds, wanted):
    """the department an order goes to: the requested one if it takes this finding, else the default for its kind"""
    if wanted:
        d = D.get(wanted)
        if d is None:
            raise HTTPException(422, f"unknown department {wanted!r}")
        if not set(kinds) & set(d["kinds"]):
            raise HTTPException(422, f"{d['name']} doesn't take this finding ({KIND_LABEL.get(kinds[0], kinds[0])}).")
        return d
    d = D.default_for(kinds[0])
    if d is None:
        raise HTTPException(422, f"no department takes {kinds[0]!r} (data/org/departments.json)")
    return d


def open_order(c, area, object_type, object_id):
    return c.execute("""select id, number from work_orders where area_slug = %s and object_type = %s and object_id = %s
                        and status not in ('closed', 'no_issue')""", (area, object_type, object_id)).fetchone()


def field_user(c, user_id, zone_id, department=None):
    """an active Field user of the order's zone and (D72) of the order's department (422 / 403 otherwise)"""
    u = c.execute("select role, zone_id, active, name, department from users where id = %s", (user_id,)).fetchone()
    if not u or u[0] != "field" or not u[2]:
        raise HTTPException(422, "Assign it to an active Field user.")
    if u[1] != zone_id:
        raise auth.forbidden("That Field user works in another zone.")
    if department is not None and u[4] != department:
        raise HTTPException(422, f"{u[3]} works in {auth.DEPARTMENT_NAME.get(u[4], 'another department')}; this work order "
                                 f"is for {auth.DEPARTMENT_NAME.get(department, department)}. Choose someone from "
                                 f"{auth.DEPARTMENT_NAME.get(department, department)}.")
    return u[3]


def is_unassigned_zone(org, zone_id):
    return (org.zones.get(zone_id) or {}).get("name") == "Unassigned"


def target_zone(request, p, area_zone, wanted):
    """D72: the zone an order goes to. Zonal office: its own zone (the area's). Head office: `wanted` (a zone of its
    corporation, not "Unassigned") or the area's zone; an area still in "Unassigned" without `wanted` -> the order waits
    at Head office ("open") until it is sent to a zone."""
    org = request.app.state.org
    if wanted is None:
        return area_zone
    if p.role != "head":
        if wanted != p.zone_id:
            raise auth.forbidden("A zonal office makes work orders for its own zone only.")
        return wanted
    if org.corp_of(wanted) != p.corporation_id:
        raise auth.forbidden("That zone is outside your corporation.")
    if is_unassigned_zone(org, wanted):
        raise HTTPException(422, "Choose a zone (North, South, …), not “Unassigned”.")
    return wanted


def no_person_for_head(p, assignee):
    if p.role == "head" and assignee is not None:
        raise auth.forbidden("Head office sends a work order to a zone; the zonal office assigns its Field staff.")


def _due(D, dept, due, request=None, p=None, kinds=None, c=None):
    """the chosen due date, else today + the corporation's days for the order's type (D82, Settings), else the
    department's due_days"""
    if due is not None:
        if due < today():
            raise HTTPException(422, "the due date can't be in the past")
        return due
    if request is not None and p is not None and kinds:
        kind = next((k for k in kinds if k in dept["kinds"]), kinds[0])
        if c is not None:                                      # inside the caller's connection (bulk)
            return today() + timedelta(days=deadlines.rule_days(c, p.corporation_id, kind, dept))
        try:
            with _pool(request).connection() as c:
                return today() + timedelta(days=deadlines.rule_days(c, p.corporation_id, kind, dept))
        except HTTPException:
            raise
        except Exception:                                      # noqa: BLE001 - the department's days
            pass
    return today() + timedelta(days=int(dept.get("due_days") or 7))


def insert_order(c, request, p, area, zone_id, dept, obj, object_type, object_id, assignee, due, demo=False, test=False,
                 route=None):
    """one new order under the numbering lock: WO-<zone letter>-<next number of this corporation and letter>.
    D72: status "zone" (with the zonal office) once it has a real zone, "open" while its zone is "Unassigned",
    "assigned" when the zonal office names its Field user at once."""
    org = request.app.state.org
    corp = org.corp_of(zone_id)
    letter = zone_letter(org, zone_id)
    c.execute("select pg_advisory_xact_lock(%s)", (LOCK_KEY,))
    last = c.execute("""select max(substring(number from '([0-9]+)$')::int) from work_orders
                        where corporation_id = %s and number like %s""", (corp, f"WO-{letter}-%")).fetchone()[0]
    number = f"WO-{letter}-{(last or 0) + 1:04d}"
    in_zone = not is_unassigned_zone(org, zone_id)
    status = "assigned" if assignee else "zone" if in_zone else "open"
    kinds = obj["kinds"]
    kind = next((k for k in kinds if k in dept["kinds"]), kinds[0])
    route = route or {}
    auto = bool(route.get("auto"))                  # geo-admin: chosen by the ward + department rule, not by a person
    sample = audit.is_sample_request(request.scope)  # D94: sample data through the normal route (labelled, audited)
    wid = c.execute("""insert into work_orders (number, corporation_id, zone_id, area_slug, department, kind, findings,
                         object_type, object_id, street, lat, lon, title, priority, priority_source, status, created_by,
                         assigned_to, assigned_by, assigned_at, due_date, demo, is_test, zone_assigned_by, zone_assigned_at,
                         ward_id, route_rule, needs_person, confirm_kind, confirm_wards, demo_set)
                       values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                               case when %s::int is null then null else now() end, %s, %s, %s, %s,
                               case when %s then now() end, %s, %s, %s, %s, %s, %s) returning id""",
                    (number, corp, zone_id, area, dept["id"], kind, kinds, object_type, object_id, obj["street"], obj["lat"],
                     obj["lon"], obj["title"], obj["priority"], obj["priority_source"], status, getattr(p, "id", None),
                     assignee, getattr(p, "id", None) if assignee and not auto else None, assignee, due, demo, test,
                     getattr(p, "id", None) if in_zone else None, in_zone, route.get("ward_id"),
                     route.get("route_rule") if (assignee or in_zone) else None,
                     None if assignee or not in_zone else route.get("needs_person"),
                     (route.get("confirm") or {}).get("kind"), (route.get("confirm") or {}).get("wards"),
                     audit.SAMPLE_SET if sample else None)).fetchone()[0]
    if sample:
        audit.note(request, sample_data=True)
    event(c, wid, p, "created", None, "open", department=dept["id"], kind=kind, due_date=due.isoformat(), demo=demo or None,
          sample=True if sample else None)
    if in_zone:
        event(c, wid, p, "sent_to_zone", "open", "zone", zone=(org.zones.get(zone_id) or {}).get("name"))
    if assignee:
        event(c, wid, None if auto else p, "assigned", "zone", "assigned", assigned_to_id=assignee,
              rule=route.get("route_rule") if auto else None)
    return wid, number


def route_zone(request, p, area_zone, ward_zone, ward_no, wanted):
    """geo-admin: the zone an order goes to. Head office's chosen zone wins (it can still send to any zone); else the
    zone of the finding's WARD (the Gazette list); else (no ward) the area's zone, as before. A zonal office makes orders
    only for findings in its own zone."""
    org = request.app.state.org
    if wanted is not None:
        return target_zone(request, p, area_zone, wanted)
    if ward_zone:
        if p.role == "zonal" and ward_zone != p.zone_id:
            raise HTTPException(422, f"This finding lies in Ward {ward_no}, {(org.zones.get(ward_zone) or {}).get('name')} zone: "
                                     "that zone's office or Head office makes its work order.")
        return ward_zone
    return area_zone


def plan_route(c, request, p, zone, ward, dept_id, assignee):
    """who an order goes to: the person a zonal office chose, else the automatic rule (autoroute.choose). D74: a finding
    on a ward border or with an approximate position is not routed: it waits until a person confirms its ward."""
    ward_id, _, ward_no, rule = ward[:4]
    conf = ward[4] if len(ward) > 4 else None
    if assignee is not None:
        name = field_user(c, assignee, zone, dept_id)
        return {"assignee": assignee, "assignee_name": name, "auto": False, "ward_id": ward_id,
                "route_rule": f"chosen by {p.name}", "needs_person": None}
    org = request.app.state.org
    if is_unassigned_zone(org, zone):
        return {"assignee": None, "assignee_name": None, "auto": False, "ward_id": ward_id, "route_rule": None,
                "needs_person": None}
    if conf:
        return {"assignee": None, "assignee_name": None, "auto": False, "ward_id": ward_id, "candidates": 0,
                "route_rule": "needs a person: confirm ward", "needs_person": autoroute.confirm_sentence(conf), "confirm": conf}
    ch = autoroute.choose(c, org, zone, ward_id, ward_no, rule, dept_id)
    return {**ch, "auto": ch["assignee"] is not None, "ward_id": ward_id}


def _bundle(request, slug):
    res, _ = request.app.state.data.read(lambda s: (s, s.bundle(slug)))
    s, b = res
    if b is None:
        raise HTTPException(404, f"area {slug!r} not found")
    return s, b


# ------------------------------------------------------------------------------------------------ static routes first
@router.get("/workorders/meta")
def wo_meta(request: Request):
    """departments (data/org/departments.json), statuses, kinds and field results in plain words"""
    p = auth.need_principal(request)
    D = depts(request)
    doc = D.doc()
    org = request.app.state.org
    org.ensure(_pool(request))
    # D72: the zones an order can be sent to (Head office: its corporation's, not "Unassigned"; Zonal office: its own)
    zones = sorted((z for z in org.zones.values() if z["corporation_id"] == p.corporation_id and z["name"] != "Unassigned"
                    and (p.role == "head" or z["id"] == p.zone_id)), key=lambda z: (z["ord"], z["name"]))
    return {"offline": False, "departments": D.all(), "confirm_with_corporation": doc.get("confirm_with_corporation", True),
            "zones": [{"id": z["id"], "name": z["name"]} for z in zones],
            "statuses": [{"id": k, "label": v} for k, v in STATUS_LABEL.items()],
            "kinds": [{"id": k, "label": v} for k, v in KIND_LABEL.items()],
            "results": [{"id": k, "label": v} for k, v in RESULT_LABEL.items()], "today": today().isoformat()}


FLAGGED_SQL = "w.visited_at is not null and (w.onsite is false or w.field_result in ('unsure', 'different'))"


@router.get("/workorders")
def wo_list(request: Request, status: Optional[str] = None, department: Optional[str] = None, zone: Optional[str] = None,
            assignee: Optional[int] = None, overdue_only: bool = Query(False, alias="overdue"), area: Optional[str] = None,
            object_type: Optional[str] = None, object_id: Optional[str] = None, page: int = 1, page_size: int = 50,
            ward: Optional[str] = None, needs_person: bool = False, confirm: bool = False,
            visited_since: Optional[datetime] = None, flagged: bool = False, escalated: bool = False,
            practice: bool = Query(False, description="D94: Field only: also the officer's own Practice visits")):
    """the user's work orders (Head office its corporation, Zonal office its zone, Field the ones assigned to it), filtered,
    with counts by status, department and zone plus overdue (over everything the user may see, not the filters)"""
    p = auth.need_principal(request)
    where, args = scope_sql(p)
    w = [where]
    if not is_test(request, p):
        w.append("not w.is_test")
    base = " and ".join(w)                                   # the counts: never a Practice visit (D94, is_test)
    if practice and p.role == "field" and not is_test(request, p):
        w[-1] = "(not w.is_test or (w.practice and w.assigned_to = %(uid)s))"
    if status:
        if status not in STATUS_LABEL:
            raise HTTPException(422, f"status must be one of {STATUSES}")
        w.append("w.status = %(status)s"); args["status"] = status
    if department:
        w.append("w.department = %(dept)s"); args["dept"] = department
    if zone:
        w.append("w.zone_id = %(zone_f)s"); args["zone_f"] = zone
    if assignee is not None:
        w.append("w.assigned_to = %(asg)s"); args["asg"] = assignee
    if area:
        w.append("w.area_slug = %(area)s"); args["area"] = area
    if object_type:
        w.append("w.object_type = %(ot)s"); args["ot"] = object_type
    if object_id:
        w.append("w.object_id = %(oid)s"); args["oid"] = object_id
    if overdue_only:
        w.append("w.status not in ('closed', 'no_issue') and w.due_date < %(today)s")
    if ward:                                                 # geo-admin: the ward filter
        w.append("w.ward_id = %(ward)s"); args["ward"] = ward
    if needs_person:                                         # geo-admin: the zonal office's "Needs a person" list
        w.append("w.status = 'zone' and w.assigned_to is null")
    if confirm:                                              # D75: the zonal office's one "Confirm ward (N)" list
        w.append(CONFIRM_SQL)
    # D83: the morning briefing's lists: visits recorded since a time; visits flagged (answered off site, or "Not sure" /
    # "Different"); escalated (open and at least the corporation's step-2 days late, i.e. with the zonal office or above)
    if visited_since is not None:
        w.append("w.visited_at >= %(vsince)s"); args["vsince"] = visited_since
    if flagged:
        w.append(FLAGGED_SQL)
    if escalated:
        w.append("w.status not in ('closed', 'no_issue') and w.due_date <= %(esc_by)s")
        args["esc_by"] = today() - timedelta(days=dict(deadlines.ladder_of(p.corporation_id))[2])
    args["today"] = today()
    page, page_size = max(1, page), max(1, min(page_size, 200))
    with _pool(request).connection() as c:
        cur = c.cursor(row_factory=dict_row)
        total = cur.execute(f"select count(*) as n from work_orders w where {' and '.join(w)}", args).fetchone()["n"]
        rows = cur.execute(SELECT + f""" where {' and '.join(w)}
                           order by (w.status in ('closed', 'no_issue')), w.due_date, array_position(array['High','Medium','Low'], w.priority), w.id
                           limit %(lim)s offset %(off)s""", {**args, "lim": page_size, "off": (page - 1) * page_size}).fetchall()
        counts = cur.execute(f"""select w.status, w.department, w.zone_id, count(*) as n,
                                       count(*) filter (where w.status not in ('closed', 'no_issue') and w.due_date < %(today)s) as late,
                                       count(*) filter (where w.status = 'zone' and w.assigned_to is null) as needs,
                                       count(*) filter (where {CONFIRM_SQL}) as confirm
                                from work_orders w where {base} group by 1, 2, 3""", args).fetchall()
        by_ward = cur.execute(f"""select wd.id, wd.number, count(*) as n from work_orders w join wards wd on wd.id = w.ward_id
                                 where {base} group by 1, 2 order by 2""", args).fetchall()
    org = request.app.state.org
    by_status, by_dept, by_zone, late, needs, confirm_n = {}, {}, {}, 0, 0, 0
    for r in counts:
        needs += r["needs"]
        confirm_n += r["confirm"]
        by_status[r["status"]] = by_status.get(r["status"], 0) + r["n"]
        by_dept[r["department"]] = by_dept.get(r["department"], 0) + r["n"]
        by_zone[r["zone_id"]] = by_zone.get(r["zone_id"], 0) + r["n"]
        late += r["late"]
    return {"offline": False, "total": total, "page": page, "page_size": page_size,
            "rows": [public(request, r) for r in rows],
            "counts": {"total": sum(by_status.values()), "overdue": late, "needs_person": needs, "confirm_ward": confirm_n,
                       "by_ward": [{"id": r["id"], "number": r["number"], "name": f"Ward {r['number']}", "n": r["n"]} for r in by_ward],
                       "by_status": [{"id": k, "label": v, "n": by_status.get(k, 0)} for k, v in STATUS_LABEL.items()],
                       "by_department": [{"id": d["id"], "name": d["name"], "n": by_dept.get(d["id"], 0)} for d in depts(request).all()],
                       "by_zone": [{"id": z, "name": (org.zones.get(z) or {}).get("name", z), "n": n} for z, n in sorted(by_zone.items())]},
            "scope": p.role, "scope_name": p.corporation_name if p.role == "head" else p.zone_name}


@router.get("/workorders/map")
def wo_map(request: Request, area: str):
    """the map layer "Open work orders": every not-closed order of the area (Head office / Zonal office)"""
    p = auth.need_area(request, area)
    with _pool(request).connection() as c:
        rows = c.cursor(row_factory=dict_row).execute(
            SELECT + " where w.area_slug = %s and w.status not in ('closed', 'no_issue')" + ("" if is_test(request, p) else " and not w.is_test")
            + " order by w.id", (area,)).fetchall()
    on = today()
    return {"offline": False, "area": area,
            "orders": [{k: v for k, v in public(request, r, on).items()
                        if k in ("id", "number", "department", "department_name", "kind_label", "object_type", "object_id",
                                 "street", "lat", "lon", "title", "priority", "status", "status_label", "overdue",
                                 "due_date", "assigned_to")} for r in rows]}


class ObjRef(BaseModel):
    object_type: str = Field(description="building | asset | dark_stretch")
    object_id: str = Field(max_length=80)


class CreateIn(ObjRef):
    area: str = Field(max_length=80)
    department: Optional[str] = Field(None, description="revenue | electrical | town_planning; default: by the finding")
    zone_id: Optional[str] = Field(None, description="Head office: the zone it goes to (default: the area's zone)")
    assigned_to: Optional[int] = Field(None, description="Zonal office only: a Field user of its zone and the order's department")
    due_date: Optional[date] = Field(None, description="default: today + the department's due_days (7 Revenue, 14 Electrical)")


def _area_zone(request, p, area):
    auth.need_area(request, area)                          # Head office: its corporation; Zonal office: its zone
    z = auth.area_zone(request, area)
    if z is None:
        raise HTTPException(422, "this area belongs to no zone yet: set it in Settings first")
    return z


@router.post("/workorders")
def wo_create(body: CreateIn, request: Request):
    """create ONE work order for a building / pole or streetlight / possible dark stretch with a finding. 409 when the
    object already has an open order (one open order per object)."""
    p = auth.need_principal(request)
    audit.note(request, area=body.area, object_kind=body.object_type, object_ref=body.object_id)
    no_person_for_head(p, body.assigned_to)
    area_zone = _area_zone(request, p, body.area)
    s, b = _bundle(request, body.area)
    obj = resolve(s, b, body.object_type, body.object_id)
    D = depts(request)
    dept = choose_department(D, obj["kinds"], body.department)
    due = _due(D, dept, body.due_date, request, p, obj["kinds"])
    try:
        with _pool(request).connection() as c:
            ward = autoroute.finding_ward(c, body.area, body.object_type, body.object_id)
            zone = route_zone(request, p, area_zone, ward[1], ward[2], body.zone_id)
            dup = open_order(c, body.area, body.object_type, body.object_id)
            if dup:
                raise HTTPException(409, f"{dup[1]} is already open for this object (one open work order per object).")
            route = plan_route(c, request, p, zone, ward, dept["id"], body.assigned_to)
            wid, number = insert_order(c, request, p, body.area, zone, dept, obj, body.object_type, body.object_id,
                                       route["assignee"], due, test=is_test(request, p), route=route)
            r = _row(c, wid)
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "This object already has an open work order (one open work order per object).") from None
    audit.note(request, object_type="work_order", object_id=str(wid), label=label_of(r), department=dept["id"], kind=r["kind"],
               assigned_to=r["assigned_name"], zone_name=(request.app.state.org.zones.get(zone) or {}).get("name"),
               ward=f"Ward {ward[2]}" if ward[2] else None, route_rule=r.get("route_rule"),
               rule=("the one active Field user of the order's zone and department who covers the finding's ward"
                     if route["auto"] else route.get("needs_person")),
               confirm_ward=(route.get("confirm") or {}).get("text"))
    return {"offline": False, **public(request, r)}


class BulkIn(BaseModel):
    area: str = Field(max_length=80)
    items: List[ObjRef] = Field(max_length=500)
    department: Optional[str] = None
    zone_id: Optional[str] = Field(None, description="Head office: the zone they go to (default: the area's zone)")
    assigned_to: Optional[int] = Field(None, description="Zonal office only")
    due_date: Optional[date] = None
    preview: bool = Field(True, description="true: only say what would be created (nothing is written)")


@router.post("/workorders/bulk")
def wo_bulk(body: BulkIn, request: Request):
    """"Create work orders for these N" (a question's result or a key number's list): preview first (by department,
    skipped duplicates and objects with nothing to act on), then create in one transaction."""
    p = auth.need_principal(request)
    if not body.preview:
        auth.demo_refuse(p)                                  # D74: a demo session sees the preview, creates nothing
    audit.note(request, area=body.area)
    no_person_for_head(p, body.assigned_to)
    area_zone = _area_zone(request, p, body.area)
    zone = target_zone(request, p, area_zone, body.zone_id) if body.zone_id else area_zone
    s, b = _bundle(request, body.area)
    D = depts(request)
    org = request.app.state.org
    plan, skipped, seen = [], [], set()
    with _pool(request).connection() as c:
        assignee_dept = None
        if body.assigned_to is not None:
            field_user(c, body.assigned_to, p.zone_id if p.role == "zonal" else zone)
            assignee_dept = c.execute("select department from users where id = %s", (body.assigned_to,)).fetchone()[0]
        for it in body.items:
            key = (it.object_type, it.object_id)
            if key in seen:
                continue
            seen.add(key)
            try:
                obj = resolve(s, b, it.object_type, it.object_id)
                dept = choose_department(D, obj["kinds"], body.department)
            except HTTPException as e:
                skipped.append({**it.model_dump(), "reason": e.detail, "why": "nothing_to_act_on"})
                continue
            dup = open_order(c, body.area, it.object_type, it.object_id)
            if dup:
                skipped.append({**it.model_dump(), "reason": f"{dup[1]} is already open", "why": "duplicate", "existing": dup[1]})
                continue
            # geo-admin: each finding goes to the zone of its own ward, and to the person covering that ward
            ward = autoroute.finding_ward(c, body.area, it.object_type, it.object_id)
            try:
                z = route_zone(request, p, area_zone, ward[1], ward[2], body.zone_id)
            except HTTPException as e:
                skipped.append({**it.model_dump(), "reason": e.detail, "why": "other_zone"})
                continue
            plan.append((it, obj, dept, z, ward))
        if assignee_dept is not None and any(d["id"] != assignee_dept for _, _, d, _, _ in plan):
            other = next(d for _, _, d, _, _ in plan if d["id"] != assignee_dept)
            raise HTTPException(422, f"Some of these go to {other['name']}, but the person chosen works in "
                                     f"{auth.DEPARTMENT_NAME.get(assignee_dept, assignee_dept)}. Create them without "
                                     "“assign all to”, or choose one department.")
        by_dept, by_zone, routes = {}, {}, []
        for it, o, d, z, ward in plan:
            by_dept[d["id"]] = by_dept.get(d["id"], 0) + 1
            by_zone[z] = by_zone.get(z, 0) + 1
            routes.append(plan_route(c, request, p, z, ward, d["id"], body.assigned_to))
        out = {"offline": False, "preview": body.preview, "area": body.area, "zone_id": zone,
               "zone_name": (org.zones.get(zone) or {}).get("name"), "will_create": len(plan),
               "by_zone": [{"id": z, "name": (org.zones.get(z) or {}).get("name"), "n": n} for z, n in sorted(by_zone.items())],
               "auto_assigned": sum(1 for r in routes if r["auto"]),
               "needs_person": sum(1 for r in routes if not r["assignee"]),
               "confirm_ward": sum(1 for r in routes if r.get("confirm")),                       # D74: the border rule
               "by_department": [{"id": d["id"], "name": d["name"], "n": by_dept[d["id"]],
                                  "due_date": _due(D, d, body.due_date).isoformat()} for d in D.all() if d["id"] in by_dept],
               "skipped": skipped,
               "skipped_duplicates": sum(1 for x in skipped if x["why"] == "duplicate"),
               "skipped_nothing": sum(1 for x in skipped if x["why"] == "nothing_to_act_on"),
               "skipped_other_zone": sum(1 for x in skipped if x["why"] == "other_zone"),
               "items": [{"object_type": it.object_type, "object_id": it.object_id, "title": o["title"], "street": o["street"],
                          "department": d["id"], "priority": o["priority"], "zone": (org.zones.get(z) or {}).get("name"),
                          "ward": f"Ward {w[2]}" if w[2] else None, "route_rule": rt["route_rule"],
                          "assigned_to": rt["assignee_name"]}
                         for (it, o, d, z, w), rt in list(zip(plan, routes))[:200]]}
        if body.preview:
            audit.skip(request)                               # a preview is not an action
            return out
        created = []
        try:
            for (it, obj, dept, z, ward), rt in zip(plan, routes):
                wid, number = insert_order(c, request, p, body.area, z, dept, obj, it.object_type, it.object_id,
                                           rt["assignee"], _due(D, dept, body.due_date, request, p, obj["kinds"], c),
                                           test=is_test(request, p), route=rt)
                created.append({"id": wid, "number": number, "route_rule": rt["route_rule"]})
        except psycopg.errors.UniqueViolation:
            raise HTTPException(409, "Another officer created a work order for one of these objects just now. "
                                     "Open the preview again.") from None
    audit.note(request, count=len(created), by_department={d["id"]: d["n"] for d in out["by_department"]},
               auto_assigned=out["auto_assigned"], needs_person=out["needs_person"], confirm_ward=out["confirm_ward"],
               routed=[f"{x['number']}: {x['route_rule'] or 'with zone'}" for x in created][:40],
               skipped_duplicates=out["skipped_duplicates"], skipped_nothing=out["skipped_nothing"],
               first=created[0]["number"] if created else None, last=created[-1]["number"] if created else None)
    return {**out, "created": created}


# ------------------------------------------------------------------------------------------------ the notice list
def _register_numbers(request, slug, cache={}):
    """property_id -> assessment number, from the area's SYNTHETIC register (never the owner)"""
    path = os.path.join(request.app.state.settings.areas_dir, slug, "register_synthetic.json")
    try:
        stamp = os.path.getmtime(path)
    except OSError:
        return {}
    hit = cache.get(path)
    if hit and hit[0] == stamp:
        return hit[1]
    with open(path, encoding="utf-8") as f:
        m = {r["property_id"]: r.get("assessment_no") for r in json.load(f) if r.get("property_id")}
    cache[path] = (stamp, m)
    return m


def _notice_zone(request, p, zone):
    org = request.app.state.org
    org.ensure(request.app.state.data.pool)
    if p.role == "zonal":
        if zone and zone != p.zone_id:
            raise auth.forbidden("This zone is outside yours.")
        return p.zone_id
    if not zone:
        raise HTTPException(422, "zone is required (the notice list is per zone)")
    if org.corp_of(zone) != p.corporation_id:
        raise auth.forbidden("This zone is outside your corporation.")
    return zone


def app_url(request):
    return (os.environ.get("APP_URL") or (request.app.state.settings.cors_origins or ["http://localhost:5173"])[0]).rstrip("/")


def notice_rows(request, c, zone, stage, ids=None, on=None):
    """ready = Revenue orders with field result "confirmed" and status Visited (numbers and dates proposed: they are
    given when the notices are drafted); drafted = status Notice drafted (their own numbers and dates)"""
    on = on or today()
    st = "visited" if stage == "ready" else "notice_drafted"
    q = SELECT + """ where w.zone_id = %(zone)s and w.department = 'revenue' and w.status = %(st)s and w.field_result = 'confirmed'"""
    args = {"zone": zone, "st": st}
    if ids:
        q += " and w.id = any(%(ids)s)"; args["ids"] = ids
    if not is_test(request, auth.current(request)):
        q += " and not w.is_test"
    q += " order by " + ("w.visited_at, w.id" if stage == "ready" else "w.notice_no")
    rows = c.cursor(row_factory=dict_row).execute(q, args).fetchall()
    out = []
    nxt = None
    base = app_url(request)
    bundles = {}
    for r in rows:
        if r["area_slug"] not in bundles:
            res, _ = request.app.state.data.read(lambda s, a=r["area_slug"]: s.bundle(a))
            bundles[r["area_slug"]] = res
        b = bundles[r["area_slug"]] or {"buildings": []}
        rec = next((x for x in b["buildings"] if x["id"] == r["object_id"]), None) if r["object_type"] == "building" else None
        pid = ((rec or {}).get("register") or {}).get("property_id")
        assess = _register_numbers(request, r["area_slug"]).get(pid) if pid else None
        if stage == "ready":
            if nxt is None:
                nxt = next_notice_seq(c, r["corporation_id"], zone_letter(request.app.state.org, zone), on.year)
            no, ndate, proposed = notice_number(request.app.state.org, zone, on.year, nxt), on, True
            nxt += 1
        else:
            no, ndate, proposed = r["notice_no"], r["notice_date"], False
        days = int((depts(request).get("revenue") or {}).get("objection_days") or 15)
        out.append({"id": r["id"], "work_order": r["number"], "notice_no": no, "proposed": proposed,
                    "notice_date": ndate.isoformat(), "objection_due": (ndate + timedelta(days=days)).isoformat(),
                    "assessment_no": assess, "assessment_note": None if assess else "not in the register (new assessment)",
                    "assessment_source": "register: sample data (no real register provided)", "street": r["street"], "area": r["area_slug"],
                    "finding": r["title"], "kind_label": KIND_LABEL.get(r["kind"], r["kind"]),
                    "verified_by": r["visited_name"], "verified_on": r["visited_at"].astimezone(IST).date().isoformat() if r["visited_at"] else None,
                    "evidence_link": f"{base}/#/workorders/{r['id']}", "has_photo": bool(r["field_photo"]),
                    "sample_note": sample_note(r.get("demo_set"))})       # D85: where relevant
    return out


def notice_number(org, zone, year, seq):
    return f"RN-{zone_letter(org, zone)}-{year}-{seq:04d}"


def next_notice_seq(c, corp, letter, year):
    last = c.execute("""select max(substring(notice_no from '([0-9]+)$')::int) from work_orders
                        where corporation_id = %s and notice_no like %s""", (corp, f"RN-{letter}-{year}-%")).fetchone()[0]
    return (last or 0) + 1


def _notice_doc(request, p, zone, stage):
    org = request.app.state.org
    with _pool(request).connection() as c:
        rows = notice_rows(request, c, zone, stage)
    zname = (org.zones.get(zone) or {}).get("name", zone)
    days = int((depts(request).get("revenue") or {}).get("objection_days") or 15)
    return {"offline": False, "zone_id": zone, "zone_name": zname, "corporation_name": (org.corps.get(org.corp_of(zone)) or {}).get("name"),
            "stage": stage, "header": NOTICE_HEADER, "objection_days": days, "today": today().isoformat(), "rows": rows,
            "department": depts(request).name("revenue")}


@router.get("/workorders/notices")
def notices(request: Request, zone: Optional[str] = None, stage: str = "ready"):
    """the Revenue notice list of one zone: work orders whose field result is "confirmed", status Visited (stage=ready,
    numbers proposed) or Notice drafted (stage=drafted). Objection due = notice date + 15 days. No owner names."""
    p = auth.need_principal(request)
    if stage not in ("ready", "drafted"):
        raise HTTPException(422, "stage must be ready or drafted")
    return _notice_doc(request, p, _notice_zone(request, p, zone), stage)


class DraftIn(BaseModel):
    zone: Optional[str] = None
    ids: Optional[List[int]] = Field(None, description="only these (default: every order ready in the zone)")


@router.post("/workorders/notices/draft")
def notices_draft(body: DraftIn, request: Request):
    """"Draft notices": every ready order of the zone (or `ids`) -> Notice drafted, with its notice number, today's date
    and the objection due date (+15 days). One transaction, under the numbering lock."""
    p = auth.need_principal(request)
    zone = _notice_zone(request, p, body.zone)
    audit.note(request, zone_id=zone, zone_name=(request.app.state.org.zones.get(zone) or {}).get("name"))
    on = today()
    days = int((depts(request).get("revenue") or {}).get("objection_days") or 15)
    with _pool(request).connection() as c:
        c.execute("select pg_advisory_xact_lock(%s)", (LOCK_KEY,))
        rows = notice_rows(request, c, zone, "ready", ids=body.ids, on=on)
        if body.ids and len(rows) != len(set(body.ids)):
            raise HTTPException(409, "Some of these work orders are not ready for a notice (Visited, result confirmed).")
        for r in rows:
            c.execute("""update work_orders set status = 'notice_drafted', notice_no = %s, notice_date = %s, objection_due = %s,
                         updated_at = now() where id = %s and status = 'visited'""",
                      (r["notice_no"], on, on + timedelta(days=days), r["id"]))
            event(c, r["id"], p, "notice_drafted", "visited", "notice_drafted", notice_no=r["notice_no"],
                  objection_due=(on + timedelta(days=days)).isoformat())
    audit.note(request, count=len(rows), first=rows[0]["notice_no"] if rows else None, last=rows[-1]["notice_no"] if rows else None)
    return {"offline": False, "drafted": [{"id": r["id"], "work_order": r["work_order"], "notice_no": r["notice_no"]} for r in rows],
            "notice_date": on.isoformat(), "objection_due": (on + timedelta(days=days)).isoformat()}


NOTICE_COLS = ["Notice no.", "Work order", "Assessment no.", "Street", "Finding (plain words)",
               "Field-verified by", "Verified on", "Evidence", "Notice date", "Objection due"]


def _notice_table(doc):
    rows = []
    for r in doc["rows"]:
        rows.append([r["notice_no"] + (" (proposed)" if r["proposed"] else ""), r["work_order"],
                     r["assessment_no"] or "— new (not in the register)", r["street"] or "—",
                     r["finding"] + (f" ({r['sample_note']})" if r.get("sample_note") else ""),
                     r["verified_by"] or "—", r["verified_on"] or "—", r["evidence_link"], r["notice_date"], r["objection_due"]])
    return rows


def _notice_title(doc):
    return (f"Notice list — {doc['zone_name']} zone, {doc['corporation_name']} · "
            f"{'ready to draft (numbers proposed)' if doc['stage'] == 'ready' else 'notices drafted'}")


def notice_pdf(doc):
    from . import report
    pdf = report._pdf_class()(orientation="L", unit="mm", format="A4")
    pdf.doc_title = "GEO-CASCADIA notice list"
    pdf.set_auto_page_break(True, margin=18)
    pdf.set_margins(12, 12, 12)
    report._font(pdf)
    pdf.alias_nb_pages()
    pdf.add_page()
    pdf.set_font("Anek", "B", 10)
    pdf.set_text_color(*report.SODIUM)
    pdf.cell(0, 6, doc["header"], new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Anek", "B", 15)
    pdf.set_text_color(*report.INK)
    pdf.multi_cell(0, 7, _notice_title(doc), new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Anek", "", 9.5)
    pdf.set_text_color(*report.INK2)
    pdf.multi_cell(0, 5, f"{doc['department']} section. Work orders whose field visit confirmed the finding. Objection due = "
                         f"notice date + {doc['objection_days']} days. Made {doc['today']}. {len(doc['rows'])} notice"
                         f"{'s' if len(doc['rows']) != 1 else ''}. Owner names are not shown.",
                   new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)
    from fpdf.fonts import FontFace
    head = FontFace(emphasis="BOLD", color=report.INK, fill_color=(236, 232, 222))
    widths = (25, 19, 25, 34, 62, 30, 19, 22, 19, 18)
    pdf.set_font("Anek", "", 8.2)
    pdf.set_draw_color(*report.LINE)
    pdf.set_line_width(0.2)
    with pdf.table(col_widths=widths, headings_style=head, line_height=4.2, text_align="LEFT", first_row_as_headings=True) as t:
        t.row(NOTICE_COLS)
        for r, raw in zip(_notice_table(doc), doc["rows"]):
            row = t.row()
            for i, v in enumerate(r):
                if i == 7:
                    row.cell("open in the app", link=raw["evidence_link"])
                else:
                    row.cell(str(v))
    if not doc["rows"]:
        pdf.ln(2)
        pdf.cell(0, 6, "No work orders are ready for a notice in this zone.")
    return bytes(pdf.output())


def notice_xlsx(doc):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    wb = Workbook()
    ws = wb.active
    ws.title = "Notice list"
    ws.append([doc["header"]])
    ws["A1"].font = Font(bold=True, color="9C4E07")
    ws.append([_notice_title(doc)])
    ws["A2"].font = Font(bold=True, size=13)
    ws.append([f"Objection due = notice date + {doc['objection_days']} days. Made {doc['today']}. Assessment numbers come "
               f"from the register (sample data, no real register provided). Owner names are not shown."])
    ws.append([])
    ws.append(NOTICE_COLS)
    hdr = ws.max_row
    for cell in ws[hdr]:
        cell.font, cell.fill = Font(bold=True), PatternFill("solid", fgColor="ECE8DE")
        cell.alignment = Alignment(wrap_text=True, vertical="top")
    for r, raw in zip(_notice_table(doc), doc["rows"]):
        ws.append(r)
        cell = ws.cell(row=ws.max_row, column=8)
        cell.hyperlink = raw["evidence_link"]
        cell.font = Font(color="9C4E07", underline="single")
    for i, col in enumerate(NOTICE_COLS, 1):
        width = max([len(col)] + [len(str(x[i - 1])) for x in _notice_table(doc)]) + 2
        ws.column_dimensions[get_column_letter(i)].width = min(60, max(10, width))
    ws.freeze_panes = ws.cell(row=hdr + 1, column=1)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def _notice_export(request, zone, stage, ext):
    p = auth.need_principal(request)
    if stage not in ("ready", "drafted"):
        raise HTTPException(422, "stage must be ready or drafted")
    z = _notice_zone(request, p, zone)
    doc = _notice_doc(request, p, z, stage)
    audit.note(request, format="PDF" if ext == "pdf" else "Excel", zone_id=z, zone_name=doc["zone_name"], stage=stage,
               rows=len(doc["rows"]))
    body = notice_pdf(doc) if ext == "pdf" else notice_xlsx(doc)
    name = f"notice_list_{z}_{stage}_{today():%Y%m%d}.{ext}"
    media = "application/pdf" if ext == "pdf" else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    return Response(body, media_type=media, headers={"Content-Disposition": f'attachment; filename="{name}"',
                                                      "Cache-Control": "no-store"})


@router.get("/workorders/notices.pdf")
def notices_pdf(request: Request, zone: Optional[str] = None, stage: str = "ready"):
    return _notice_export(request, zone, stage, "pdf")


@router.get("/workorders/notices.xlsx")
def notices_xlsx(request: Request, zone: Optional[str] = None, stage: str = "ready"):
    return _notice_export(request, zone, stage, "xlsx")


# ------------------------------------------------------------------------------------------------ one order
def _shape(request, r):
    """what the small plan draws: the object (outline / point / line), nearby building outlines, the street's lines.
    Outlines only: no register fields."""
    try:
        res, _ = request.app.state.data.read(lambda s: s.bundle(r["area_slug"]))
    except Exception:                                        # noqa: BLE001
        res = None
    if not res:
        return None
    b = res
    out = {"object": None, "neighbours": [], "streets": []}
    kx = 111320 * math.cos(math.radians(r["lat"] or 0))
    near = lambda la, lo, m: math.hypot((lo - r["lon"]) * kx, (la - r["lat"]) * 110540) <= m
    if r["object_type"] == "building":
        rec = next((x for x in b["buildings"] if x["id"] == r["object_id"]), None)
        ring = ((rec or {}).get("footprint") or {}).get("polygon_latlon")
        out["object"] = {"type": "polygon", "ring": ring} if ring else {"type": "point", "lat": r["lat"], "lon": r["lon"]}
        ds = [v.get("dist_m") for v in (((rec or {}).get("evidence") or {}).get("views") or []) if v.get("dist_m") is not None]
        out["camera_m"] = round(min(ds)) if ds else None                 # D72: "about N m from the camera"
    elif r["object_type"] == "asset":
        rec = next((x for x in b["assets"] if x["id"] == r["object_id"]), None)
        out["object"] = {"type": "point", "lat": r["lat"], "lon": r["lon"], "asset": (rec or {}).get("type"),
                         "uncertainty_m": (rec or {}).get("uncertainty_m")}
    else:
        disp = (b.get("gap_display") or {}).get(r["object_id"]) or {}
        g = next((x for x in b["streetlight_gaps"] if x["id"] == r["object_id"]), None) or {}
        path = disp.get("path") or ([[g["start"][1], g["start"][0]], [g["end"][1], g["end"][0]]] if g else [])
        out["object"] = {"type": "line", "coords": [[la, lo] for lo, la in path]}
    reach = 140 if r["object_type"] == "dark_stretch" else 70
    for x in b["buildings"]:
        if x["id"] != r["object_id"] and near(x["lat"], x["lon"], reach):
            ring = (x.get("footprint") or {}).get("polygon_latlon")
            if ring:
                out["neighbours"].append(ring)
    for s in b.get("streets") or []:
        if s.get("name") == r["street"] or s.get("street") == r["street"]:
            out["streets"].append({"name": r["street"], "geometry": s.get("geometry"), "length_m": s.get("length_m")})
    return out


@router.get("/workorders/{wid}")
def wo_get(wid: int, request: Request):
    """one work order with its timeline and what the small plan draws"""
    p, r = need_wo(request, wid)
    audit.skip(request)                                       # reading is logged by the app as "opened" (POST /audit/open)
    with _pool(request).connection() as c:
        ev = c.cursor(row_factory=dict_row).execute(
            "select id, at, user_name, action, from_status, to_status, details from work_order_events "
            "where work_order_id = %s order by at, case action when 'created' then 0 when 'sent_to_zone' then 1 else 2 end, id",
            (wid,)).fetchall()
    names = {}
    ids = {(e["details"] or {}).get(k) for e in ev for k in ("assigned_to_id", "reassigned_from_id", "cleared_assignee_id")
           if (e["details"] or {}).get(k)}
    if ids:
        with _pool(request).connection() as c:
            names = dict(c.execute("select id, name from users where id = any(%s)", (list(ids),)).fetchall())
    timeline = []
    for e in ev:
        d = dict(e["details"] or {})
        for k in ("assigned_to", "reassigned_from", "cleared_assignee"):
            if d.get(f"{k}_id"):
                d[k] = names.get(d[f"{k}_id"])
        timeline.append({"id": e["id"], "at": e["at"].isoformat(), "who": e["user_name"], "action": e["action"],
                         # D5: never a raw code word on the timeline (an unknown one reads as words, as in timeline.py)
                         "label": EVENT_WORDS.get(e["action"], e["action"].replace("_", " ").capitalize()),
                         "from": e["from_status"], "to": e["to_status"],
                         "from_label": STATUS_LABEL.get(e["from_status"]), "to_label": STATUS_LABEL.get(e["to_status"]),
                         "details": d})
    out = {"offline": False, **public(request, r), "timeline": timeline, "plan": _shape(request, r),
           "next": next_actions(p, r, depts(request))}
    if r["object_type"] == "building":                        # D84: the Field helper (front point, radius, what the system found)
        from . import ownercheck
        with _pool(request).connection() as c:
            flat, flon = proofcheck.front_point(c, r)
            rad = proofcheck.radius(c, r["corporation_id"])
            try:
                out["owner"] = ownercheck.summary(c, r["id"])    # D85: the latest self-check link and its answer
            except Exception:                                  # noqa: BLE001 - before migration 026
                out["owner"] = None
        f = proofcheck.system_facts(request, r)
        out["front"] = {"lat": flat, "lon": flon, "radius_m": rad}
        out["system"] = {"floors": f["floors"], "use": f["use"], "sign": f["name"]}
    return out


OWNER_NOTE = "Confirmed by the owner through the self-check link (no field visit)."


def owner_skipped(r):
    """R2: the owner confirmed and Head office's rule skipped the field visit (no officer visited)"""
    return r["status"] == "visited" and r.get("visited_by") is None and r.get("field_note") == OWNER_NOTE


def next_actions(p, r, D):
    """the buttons the app offers this user on this order (the API checks each one again)"""
    st, dept = r["status"], D.get(r["department"]) or {}
    if p.role == "field":
        return ["visit"] if st == "assigned" and r["assigned_to"] == p.id else []
    out = []
    # D72: Head office routes to a zone; the zonal office assigns its own Field staff
    if p.role == "head" and st in ("open", "zone", "assigned"):
        out += ["route", "due"]
    if p.role == "zonal" and st in ("zone", "assigned"):
        out += ["assign", "due"]
    if p.role == "zonal" and owner_skipped(r):                   # R2: send it back for a visit after all
        out.append("assign")
    if p.role in ("head", "zonal") and confirm_public(r):           # D74: pick the ward (one click)
        out.append("confirm_ward")
    if st == "visited":
        if dept.get("outcome") == "notice" and r["field_result"] == "confirmed":
            out.append("notice_drafted")
        if dept.get("outcome") == "fixed" and r["field_result"] in ("confirmed", "different"):
            out.append("fixed")
        if dept.get("outcome") == "none":
            out.append("closed")
    if st in ("notice_drafted", "fixed"):
        out.append("closed")
    if st in ("open", "zone", "assigned", "visited"):
        out.append("no_issue")
    if st not in CLOSED and st not in ("open", "zone", "assigned"):
        out.append("due")
    return out


@router.get("/workorders/{wid}/plan")
def wo_plan(wid: int, request: Request):
    """the roads around the order for the small plan (same shape as /areas/{slug}/minimap; OpenStreetMap, cached)"""
    _, r = need_wo(request, wid)
    audit.skip(request)
    res, _ = request.app.state.data.read(lambda s: s.bundle(r["area_slug"]))
    reach = 220
    bb = minimap.bounds_of([r["lat"]], [r["lon"]], reach)
    st = request.app.state.settings
    rd = minimap.roads(res or {}, None, os.path.join(st.data_dir, "cache", "streetpick"), deadline=time.monotonic() + 3.0, bb=bb)
    return {"offline": False, "roads": rd["roads"], "roads_available": rd["available"], "stops": [], "stops_available": False}


@router.get("/workorders/{wid}/photo")
def wo_photo(wid: int, request: Request):
    """a 10-minute signed link to the field visit photo (private bucket)"""
    _, r = need_wo(request, wid)
    if not r["field_photo"]:
        raise HTTPException(404, "no field photo for this work order")
    return {"offline": False, "url": storage.signed_url(request.app.state.settings, r["field_photo"]), "expires_in": 600}


class AssignIn(BaseModel):
    user_id: Optional[int] = Field(None, description="a Field user of the order's zone and department; null = clear "
                                                     "(back to the zone office)")


@router.post("/workorders/{wid}/assign")
def wo_assign(wid: int, body: AssignIn, request: Request):
    """D72: the ZONAL OFFICE assigns (or re-assigns, or clears) one of its Field staff, of the order's department, while
    the order is with the zone or assigned. Head office sends orders to zones (POST /workorders/{wid}/zone)."""
    p, r = need_wo(request, wid, field_ok=False)
    if p.role == "head":
        raise auth.forbidden("Head office sends a work order to a zone; the zonal office assigns its Field staff.")
    again = owner_skipped(r)                                   # R2: the owner confirmed, the zonal office wants a visit
    if r["status"] not in ("zone", "assigned") and not (again and body.user_id is not None):
        raise HTTPException(409, f"A work order that is {STATUS_LABEL[r['status']]} can't be assigned.")
    if r["status"] == "assigned" and body.user_id is not None and body.user_id == r["assigned_to"]:
        # D2: the same person again changes nothing: said plainly, no timeline or audit entry
        raise HTTPException(409, f"Already assigned to {r['assigned_name'] or 'this person'}.")
    with _pool(request).connection() as c:
        if again:                                              # back to "to visit": the owner's answer stays on the order
            c.execute("""update work_orders set field_result = null, field_note = null, visited_at = null
                         where id = %s""", (wid,))
        name = field_user(c, body.user_id, r["zone_id"], r["department"]) if body.user_id is not None else None
        to = "assigned" if body.user_id is not None else "zone"
        c.execute("""update work_orders set assigned_to = %s, assigned_by = %s, assigned_at = case when %s::int is null then null
                     else now() end, status = %s, updated_at = now(), route_rule = %s, needs_person = %s where id = %s""",
                  (body.user_id, p.id, body.user_id, to, f"chosen by {p.name}" if body.user_id is not None else None,
                   None if body.user_id is not None else f"Assignment cleared by {p.name}. Choose a person.", wid))
        event(c, wid, p, "assigned" if body.user_id is not None else "unassigned", r["status"], to, assigned_to_id=body.user_id,
              reassigned_from_id=r["assigned_to"] if r["assigned_to"] and r["assigned_to"] != body.user_id else None)
        r2 = _row(c, wid)
    audit.note(request, assigned_to=name, assigned_to_id=body.user_id, to=to,
               reassigned_from=r["assigned_name"] if r["assigned_to"] and r["assigned_to"] != body.user_id else None)
    return {"offline": False, **public(request, r2)}


class ZoneIn(BaseModel):
    zone_id: str = Field(max_length=60, description="a zone of the Head office's corporation (not Unassigned)")


@router.post("/workorders/{wid}/zone")
def wo_zone(wid: int, body: ZoneIn, request: Request):
    """D72: Head office sends an order to a zone, or re-routes it to another zone (an assigned Field user of the old zone
    is cleared). Logged as an event and an audit row."""
    p, r = need_wo(request, wid, field_ok=False)
    if r["status"] not in ("open", "zone", "assigned"):
        raise HTTPException(409, f"A work order that is {STATUS_LABEL[r['status']]} can't be sent to another zone.")
    org = request.app.state.org
    zone = target_zone(request, p, r["zone_id"], body.zone_id)
    if zone == r["zone_id"] and r["status"] != "open":
        raise HTTPException(409, f"It is already with {(org.zones.get(zone) or {}).get('name')} zone.")
    with _pool(request).connection() as c:
        # geo-admin: in the new zone the ward + department rule runs again (the finding's ward does not change)
        ward = autoroute.finding_ward(c, r["area_slug"], r["object_type"], r["object_id"])
        if r.get("ward_confirmed_at"):                       # D74: a ward a person confirmed is kept
            ward = (r["ward_id"], None, r.get("ward_number"), "confirmed", None)
        rt = plan_route(c, request, p, zone, ward, r["department"], None)
        c.execute("""update work_orders set zone_id = %s, status = %s, zone_assigned_by = %s, zone_assigned_at = now(),
                     assigned_to = %s, assigned_by = null, assigned_at = case when %s::int is null then null else now() end,
                     updated_at = now(), ward_id = %s, route_rule = %s, needs_person = %s, confirm_kind = %s,
                     confirm_wards = %s where id = %s""",
                  (zone, "assigned" if rt["assignee"] else "zone", p.id, rt["assignee"], rt["assignee"], ward[0],
                   rt["route_rule"], rt["needs_person"], (rt.get("confirm") or {}).get("kind"),
                   (rt.get("confirm") or {}).get("wards"), wid))
        event(c, wid, p, "sent_to_zone", r["status"], "zone", zone=(org.zones.get(zone) or {}).get("name"),
              from_zone=(org.zones.get(r["zone_id"]) or {}).get("name") if r["status"] != "open" else None,
              cleared_assignee_id=r["assigned_to"])
        if rt["assignee"]:
            event(c, wid, None, "assigned", "zone", "assigned", assigned_to_id=rt["assignee"], rule=rt["route_rule"])
        r2 = _row(c, wid)
    audit.note(request, zone_name=(org.zones.get(zone) or {}).get("name"),
               from_zone=(org.zones.get(r["zone_id"]) or {}).get("name") if r["status"] != "open" else None,
               cleared_assignee=r["assigned_name"], route_rule=rt["route_rule"], assigned_to=rt["assignee_name"])
    return {"offline": False, **public(request, r2)}


class WardIn(BaseModel):
    ward_id: str = Field(max_length=40, description="one of the wards offered (confirm_ward.wards) or a ward of the order's zone")


# D75: an order waiting for a person to confirm its ward (the same test as confirm_public, in SQL)
CONFIRM_SQL = ("w.confirm_kind is not null and w.ward_confirmed_at is null and w.status in ('open', 'zone') "
               "and w.assigned_to is null")


def confirm_ward(c, request, p, r, ward_id):
    """D74: set the confirmed ward of one order and run the ward + department rule on it. Returns (the order as stored,
    the audit details). A ward not offered and not of the order's zone is refused (422)."""
    conf = confirm_public(r)
    if not conf:
        raise HTTPException(409, f"{r['number']}: its ward doesn't need confirming.")
    org = request.app.state.org
    w = c.execute("select id, number, zone_id, corporation_id from wards where id = %s", (ward_id,)).fetchone()
    offered = [x["id"] for x in conf["wards"]]
    if not w or w[3] != r["corporation_id"] or (w[0] not in offered and w[2] != r["zone_id"]):
        raise HTTPException(422, "Choose one of the wards offered, or a ward of this zone.")
    zone = w[2]
    rt = plan_route(c, request, p, zone, (w[0], zone, w[1], "confirmed", None), r["department"], None)
    moved = zone != r["zone_id"]
    c.execute("""update work_orders set ward_id = %s, ward_confirmed_by = %s, ward_confirmed_at = now(), zone_id = %s,
                 status = %s, assigned_to = %s, assigned_by = null,
                 assigned_at = case when %s::int is null then null else now() end, route_rule = %s, needs_person = %s,
                 zone_assigned_by = case when %s then %s else zone_assigned_by end,
                 zone_assigned_at = case when %s then now() else zone_assigned_at end, updated_at = now()
                 where id = %s""",
              (w[0], p.id, zone, "assigned" if rt["assignee"] else "zone", rt["assignee"], rt["assignee"],
               rt["route_rule"], rt["needs_person"], moved, p.id, moved, r["id"]))
    event(c, r["id"], p, "ward_confirmed", r["status"], r["status"], ward=f"Ward {w[1]}",
          offered=[x["name"] for x in conf["wards"]], why=conf["text"],
          zone=(org.zones.get(zone) or {}).get("name") if moved else None)
    if rt["assignee"]:
        event(c, r["id"], None, "assigned", "zone", "assigned", assigned_to_id=rt["assignee"], rule=rt["route_rule"])
    details = {"ward": f"Ward {w[1]}", "offered": [x["name"] for x in conf["wards"]], "why": conf["text"],
               "route_rule": rt["route_rule"], "assigned_to": rt["assignee_name"],
               "zone_name": (org.zones.get(zone) or {}).get("name") if moved else None}
    return _row(c, r["id"]), details


@router.post("/workorders/{wid}/ward")
def wo_ward(wid: int, body: WardIn, request: Request):
    """D74: the zonal office (or Head office) confirms the ward of an order whose finding lies on a ward border or has an
    approximate position. One click; logged (who, which ward, the wards offered). The ward + department rule then runs
    on the chosen ward: exactly one person covering it -> assigned; otherwise it stays in "Needs a person". A ward of
    another zone sends the order to that zone."""
    p, r = need_wo(request, wid, field_ok=False)
    if not confirm_public(r):
        raise HTTPException(409, "This work order's ward doesn't need confirming.")
    with _pool(request).connection() as c:
        r2, details = confirm_ward(c, request, p, r, body.ward_id)
    audit.note(request, **details)
    return {"offline": False, **public(request, r2)}


class WardBulkIn(BaseModel):
    ids: List[int] = Field(min_length=1, max_length=200, description="work orders waiting for their ward to be confirmed")
    ward_id: str = Field(max_length=40, description="the same ward for all of them (offered by each, or of its zone)")


@router.post("/workorders/ward-bulk")
def wo_ward_bulk(body: WardBulkIn, request: Request):
    """D75: "Confirm ward (N)": the same ward for several orders in one click. All or nothing: every order must be the
    user's, still waiting, and offer that ward (or be in its zone); otherwise nothing changes and the sentence names the
    orders that don't fit. Each confirmation is its own audit row (one per order), as if clicked one by one."""
    p = auth.need_principal(request)
    ids = list(dict.fromkeys(body.ids))
    with _pool(request).connection() as c:
        rows = {r["id"]: r for r in c.cursor(row_factory=dict_row).execute(SELECT + " where w.id = any(%s)", (ids,)).fetchall()}
        bad = []
        for i in ids:
            r = rows.get(i)
            if not r or not can_zone(request, p, r["zone_id"]):
                raise HTTPException(404, f"work order {i} not found")
            conf = confirm_public(r)
            ok = conf and (body.ward_id in [x["id"] for x in conf["wards"]] or c.execute(
                "select 1 from wards where id = %s and zone_id = %s", (body.ward_id, r["zone_id"])).fetchone())
            if not ok:
                bad.append(r["number"])
        if bad:
            audit.note(request, result="failed", count=len(ids), not_fitting=bad)
            raise HTTPException(422, f"{', '.join(bad)}: {'it doesn’t' if len(bad) == 1 else 'they don’t'} offer this "
                                     "ward (or no longer wait for one). Unselect them, or choose their ward on their row.")
        done = []
        with c.transaction():
            for i in ids:
                r2, details = confirm_ward(c, request, p, rows[i], body.ward_id)
                done.append(r2)
                audit.also(request, action="workorder.ward", object_type="work_order", object_id=str(i),
                           area=r2["area_slug"], label=label_of(r2), bulk=len(ids), **details)
    audit.skip(request)                                       # the rows above, one per order, are the record
    return {"offline": False, "count": len(done), "rows": [public(request, r) for r in done]}


def onsite_distance(c, r, lat, lon):
    """D75: metres (geodesic) from the phone to the object of the order: a building's outline (its point when it has
    none), a pole / streetlight's point, a dark stretch's line; the order's own point when the object isn't stored."""
    q = {"building": "select coalesce(b.footprint, b.geom) from buildings b where b.area_id = a.id and b.id = %(id)s",
         "asset": "select s.geom from assets s where s.area_id = a.id and s.id = %(id)s",
         "dark_stretch": "select g.geom from streetlight_gaps g where g.area_id = a.id and g.id = %(id)s"}.get(r["object_type"])
    you = "ST_SetSRID(ST_MakePoint(%(lon)s, %(lat)s), 4326)::geography"
    got = None
    if q:
        got = c.execute(f"select ST_Distance(({q})::geography, {you}) from areas a where a.slug = %(area)s",
                        {"id": r["object_id"], "area": r["area_slug"], "lat": lat, "lon": lon}).fetchone()
    if (not got or got[0] is None) and r["lat"] is not None and r["lon"] is not None:
        got = c.execute(f"select ST_Distance(ST_SetSRID(ST_MakePoint(%(olon)s, %(olat)s), 4326)::geography, {you})",
                        {"olat": r["lat"], "olon": r["lon"], "lat": lat, "lon": lon}).fetchone()
    return float(got[0]) if got and got[0] is not None else None


def onsite_verdict(dist_m):
    """True = answered on site (within ONSITE_M), False = off site (farther, or no location)"""
    return dist_m is not None and dist_m <= ONSITE_M


@router.post("/workorders/{wid}/visit")
def wo_visit(wid: int, request: Request,
             result: str = Form(..., description="confirmed (Yes) | not_found (No) | unsure (Not sure); "
                                                 "different (D72) still accepted"),
             note: Optional[str] = Form(None, max_length=1000),
             photo: Optional[UploadFile] = File(None, description="optional (D75): the person's own photo, a JPEG of at "
                                                "most 1280 px on the longer side and 400 KB"),
             gps_lat: Optional[float] = Form(None), gps_lon: Optional[float] = Form(None),
             gps_accuracy_m: Optional[float] = Form(None),
             details: Optional[str] = Form(None, max_length=2000, description='D72, with result "different": JSON '
                                           '{"floors": 3, "shop_to_house": true, "house_to_shop": true, "bigger": true, '
                                           '"other": "short note"} — at least one'),
             client_id: Optional[str] = Form(None, max_length=64, description="D75: the phone's id for this answer: a "
                                             "resend of an answer that already arrived is answered, not refused"),
             photo_taken_at: Optional[str] = Form(None, max_length=40, description="D75: when the photo was taken "
                                                  "(ISO 8601), if the phone knows"),
             proof: Optional[bool] = Form(None, description="D84: the Field helper's building visit: the GPS gate "
                                          "(within the corporation's radius of the building's front), a live photo "
                                          "(required) and the local photo check"),
             floors: Optional[int] = Form(None, ge=1, le=60, description="D84: floors the officer counted"),
             use: Optional[str] = Form(None, description="D84: shop | house | mixed | other"),
             reason: Optional[str] = Form(None, max_length=300, description="D84: with Can't find it: why")):
    """Field (the assigned user only): the answer (Yes / No / Not sure), an optional note and an optional own photo ->
    Visited. D75: the phone's location (optional; the browser gives it only over HTTPS) decides "Answered on site"
    (within ONSITE_M of the object) or "Answered off site" (farther, or no location); both are saved. The photo is
    checked and stripped of every metadata field but its time (fieldphoto.py) before it is stored."""
    p, r = need_wo(request, wid)
    if p.role != "field":
        raise auth.forbidden("Only the Field user the work order is assigned to records the visit.")
    cid = (client_id or "").strip() or None
    if cid and r["status"] != "assigned" and r.get("field_client_id") == cid and r["visited_by"] == p.id:
        audit.skip(request)                                     # D75: the phone resent an answer that already arrived
        return {"offline": False, "already": True, **public(request, r)}
    if r["status"] != "assigned":
        raise HTTPException(409, f"This work order is {STATUS_LABEL[r['status']]}: a visit is recorded only when it is Assigned.")
    if result not in RESULT_LABEL:
        raise HTTPException(422, "Choose an answer: Yes, No or Not sure.")
    diff = parse_details(details) if result == "different" else None
    if proof:                                                   # D84: the Field helper's own answers
        if r["object_type"] != "building" or result not in ("confirmed", "not_found"):
            raise HTTPException(422, "Choose: This is the building, or Can't find it.")
        if use is not None and use not in FIELD_USE:
            raise HTTPException(422, "Choose the use: Shop, House, Mixed or Other.")
        if result == "not_found" and not (reason or "").strip():
            raise HTTPException(422, "Say why you can't find it.")
        if photo is None or not photo.filename:
            raise HTTPException(422, "Take a photo of the front or the signboard to send this visit.")
        diff = {k: v for k, v in {"floors": floors if result == "confirmed" else None,
                                  "use": use if result == "confirmed" else None,
                                  "reason": (reason or "").strip()[:300] if result == "not_found" else None}.items() if v}
    content, taken = None, None
    if photo is not None and photo.filename:
        if photo.content_type != "image/jpeg":
            raise HTTPException(415, "The photo must be a JPEG. Take it again from the app.")
        try:
            content, taken = fieldphoto.prepare(photo.file.read(fieldphoto.PHOTO_MAX_BYTES + 1), photo_taken_at)
        except fieldphoto.PhotoProblem as e:
            raise HTTPException(422, str(e)) from None
    gps = None
    if gps_lat is not None or gps_lon is not None:
        if gps_lat is None or gps_lon is None or not (-90 <= gps_lat <= 90 and -180 <= gps_lon <= 180):
            raise HTTPException(422, "The location needs both latitude and longitude.")
        gps = (gps_lat, gps_lon, gps_accuracy_m)
    note = (note or "").strip() or None
    with _pool(request).connection() as c:
        front = proofcheck.gate(c, r, gps) if proof else None     # D84: refuses (422) when too far with good GPS
    path = storage.upload_photo(request.app.state.settings, r["area_slug"], r["number"], content, "image/jpeg",
                                kind="workorder") if content else None
    proof_status = ("checking" if result == "confirmed" and content else "not_checked") if proof else None
    with _pool(request).connection() as c:
        dist = onsite_distance(c, r, gps[0], gps[1]) if gps else None
        onsite = onsite_verdict(dist)
        n = c.execute("""update work_orders set status = 'visited', field_result = %s, field_note = %s, field_photo = %s,
                         visited_by = %s, visited_at = now(), gps_lat = %s, gps_lon = %s, gps_accuracy_m = %s, updated_at = now(),
                         field_details = %s, onsite = %s, onsite_m = %s, field_client_id = %s, photo_taken_at = %s,
                         proof_status = %s, proof_score = null, proof_reason = %s, proof_checked_at = null,
                         weak_gps = %s, front_m = %s, proof_review = null, proof_reviewed_by = null, proof_reviewed_at = null
                         where id = %s and status = 'assigned' and assigned_to = %s""",
                      (result, note, path, p.id, *(gps or (None, None, None)), Jsonb(diff) if diff else None, onsite,
                       dist, cid, taken, proof_status,
                       "Not compared: the building wasn't found" if proof_status == "not_checked" else None,
                       bool(front and front[1]), front[0] if front else None, wid, p.id)).rowcount
        if n != 1:
            raise HTTPException(409, "This work order changed meanwhile: open it again.")
        event(c, wid, p, "visited", "assigned", "visited", result=result, has_note=bool(note), has_photo=bool(path),
              gps=bool(gps), onsite=onsite, onsite_m=round(dist) if dist is not None else None,
              different=(sorted(k for k in (diff or {}) if k != "other") + (["other"] if (diff or {}).get("other") else []) or None)
              if result == "different" else None,
              **({"proof": True, "front_m": round(front[0]), "weak_gps": front[1], "radius_m": front[2],
                  "floors": (diff or {}).get("floors"), "use": (diff or {}).get("use")} if front else {}))
        r2 = _row(c, wid)
    if proof_status == "checking":                              # D84: the local photo check, after the answer is saved
        proofcheck.start_check(request.app, wid, content, (diff or {}).get("floors"))
    audit.note(request, field_result=result, has_note=bool(note), has_photo=bool(path), gps=bool(gps),
               onsite=onsite, onsite_m=round(dist) if dist is not None else None,
               different=sorted((diff or {}).keys()) or None)                   # the choices, never the note text
    return {"offline": False, **public(request, r2)}


def parse_details(raw):
    """the "Different" quick choices: at least one; floors 1-60; shop <-> house one way; other needs a short note"""
    try:
        d = json.loads(raw) if raw else {}
    except ValueError:
        d = None
    if not isinstance(d, dict):
        raise HTTPException(422, "Say what is different: more floors, shop or house, bigger, or other with a note.")
    out = {}
    if d.get("floors") not in (None, "", 0):
        try:
            fl = int(d["floors"])
        except (TypeError, ValueError):
            fl = 0
        if not 1 <= fl <= 60:
            raise HTTPException(422, "The number of floors must be between 1 and 60.")
        out["floors"] = fl
    if d.get("shop_to_house") and d.get("house_to_shop"):
        raise HTTPException(422, "Choose one: now a house, or now a shop.")
    for k in ("shop_to_house", "house_to_shop", "bigger"):
        if d.get(k) is True:
            out[k] = True
    if d.get("other") is not None and d.get("other") is not False:
        other = str(d["other"]).strip() if not isinstance(d["other"], bool) else ""
        if not other:
            raise HTTPException(422, "With “Other”, write a short note of what is different.")
        out["other"] = other[:300]
    if not out:
        raise HTTPException(422, "Say what is different: more floors, shop or house, bigger, or other with a note.")
    return out


class StatusIn(BaseModel):
    to: str = Field(description="notice_drafted | fixed | closed | no_issue")
    note: Optional[str] = Field(None, max_length=500, description="a short reason (no_issue)")


@router.post("/workorders/{wid}/status")
def wo_status(wid: int, body: StatusIn, request: Request):
    """Head office / Zonal office move an order on: Visited -> Notice drafted (Revenue, result confirmed) / Fixed
    (Electrical) / Closed (Town Planning); Notice drafted / Fixed -> Closed; Open / Assigned / Visited -> No issue found.
    Any other jump is refused (409)."""
    p, r = need_wo(request, wid, field_ok=False)
    audit.note(request, to=body.to, from_status=r["status"])
    if body.to not in ("notice_drafted", "fixed", "closed", "no_issue"):
        raise HTTPException(422, "to must be notice_drafted, fixed, closed or no_issue")
    allowed = next_actions(p, r, depts(request))
    if body.to not in allowed:
        raise HTTPException(409, f"Not a valid step: {STATUS_LABEL[r['status']]} → {STATUS_LABEL[body.to]} "
                                 f"({depts(request).name(r['department'])}"
                                 f"{', field result ' + RESULT_LABEL[r['field_result']].lower() if r['field_result'] else ''}).")
    on = today()
    days = int((depts(request).get("revenue") or {}).get("objection_days") or 15)
    with _pool(request).connection() as c:
        if body.to == "notice_drafted":
            c.execute("select pg_advisory_xact_lock(%s)", (LOCK_KEY,))
            no = notice_number(request.app.state.org, r["zone_id"], on.year,
                               next_notice_seq(c, r["corporation_id"], zone_letter(request.app.state.org, r["zone_id"]), on.year))
            n = c.execute("""update work_orders set status = 'notice_drafted', notice_no = %s, notice_date = %s, objection_due = %s,
                             updated_at = now() where id = %s and status = %s""",
                          (no, on, on + timedelta(days=days), wid, r["status"])).rowcount
            extra = {"notice_no": no, "objection_due": (on + timedelta(days=days)).isoformat()}
        else:
            n = c.execute(f"""update work_orders set status = %s, updated_at = now()
                              {", closed_at = now()" if body.to in CLOSED else ""} where id = %s and status = %s""",
                          (body.to, wid, r["status"])).rowcount
            extra = {}
        if n != 1:
            raise HTTPException(409, "This work order changed meanwhile: open it again.")
        event(c, wid, p, body.to, r["status"], body.to, has_note=bool(body.note), **extra)
        r2 = _row(c, wid)
    audit.note(request, **extra)
    return {"offline": False, **public(request, r2)}


class DueIn(BaseModel):
    due_date: date


@router.patch("/workorders/{wid}")
def wo_due(wid: int, body: DueIn, request: Request):
    """Head office / Zonal office change the due date of an order that is not closed"""
    p, r = need_wo(request, wid, field_ok=False)
    if r["status"] in CLOSED:
        raise HTTPException(409, "A closed work order keeps its due date.")
    if body.due_date < r["created_at"].astimezone(IST).date():
        raise HTTPException(422, "the due date can't be before the order was created")
    with _pool(request).connection() as c:
        c.execute("update work_orders set due_date = %s, updated_at = now() where id = %s", (body.due_date, wid))
        event(c, wid, p, "due_changed", r["status"], r["status"], **{"from": r["due_date"].isoformat(), "due": body.due_date.isoformat()})
        r2 = _row(c, wid)
    audit.note(request, due_from=r["due_date"].isoformat(), due_to=body.due_date.isoformat())
    return {"offline": False, **public(request, r2)}


class RemindIn(BaseModel):
    ids: List[int] = Field(min_length=1, max_length=50, description="overdue work orders of the user's scope")
    preview: bool = Field(True, description="true: only say who would be reminded (nothing is sent)")


@router.post("/workorders/remind")
def wo_remind(body: RemindIn, request: Request):
    """D90: a reminder notification ("Reminder: overdue") to whoever has each OVERDUE order — its field officer, or the
    zone's zonal office while nobody is assigned. Head office: its corporation; a zonal office: its zone. At most one
    reminder per order per day (the notification's dedupe key); a work-order event "Reminder sent" each. Preview first."""
    p = auth.need_principal(request)
    if not body.preview:
        auth.demo_refuse(p)
    where, args = scope_sql(p)
    on = today()
    with _pool(request).connection() as c:
        rows = c.cursor(row_factory=dict_row).execute(
            SELECT + f" where {where} and w.id = any(%(ids)s) and w.status not in ('closed', 'no_issue') and w.due_date < %(today)s",
            {**args, "ids": body.ids, "today": on}).fetchall()
        done_today = {r[0] for r in c.execute("""select work_order_id from notifications where dedupe_key = any(%s)""",
                                              ([f"remind:{r['id']}:{on}" for r in rows],)).fetchall()}
        todo = [r for r in rows if r["id"] not in done_today]
        to = {}
        for r in todo:
            ids = [r["assigned_to"]] if r["assigned_to"] else deadlines._people(c, "zonal", zone=r["zone_id"])
            to[r["id"]] = ids
        names = {}
        uids = sorted({u for v in to.values() for u in v})
        if uids:
            names = dict(c.execute("select id, name from users where id = any(%s)", (uids,)).fetchall())
        out = {"offline": False, "preview": body.preview, "orders": len(todo), "people": len(uids),
               "names": [names.get(u, "?") for u in uids][:12], "already_today": len(rows) - len(todo),
               "not_overdue": len(set(body.ids)) - len(rows)}
        if body.preview:
            audit.skip(request)
            return out
        sent = 0
        for r in todo:
            late = (on - r["due_date"]).days
            mine = r["title"] + (f" · {r['street']}" if r["street"] else "")
            what = f"{r['number']} · {r['title']}" + (f" · {r['street']}" if r["street"] else "")
            sent += deadlines.notify(c, to[r["id"]], "overdue", r["id"], "Reminder: overdue",
                                     f"{mine if r['assigned_to'] else what} · {late} day{'s' if late != 1 else ''} late",
                                     f"remind:{r['id']}:{on}")
            event(c, r["id"], p, "reminded", r["status"], r["status"], days_late=late, to=len(to[r["id"]]))
            audit.also(request, action="workorder.remind", object_type="work_order", object_id=str(r["id"]), area=r["area_slug"],
                       label=label_of(r), days_late=late)
    audit.skip(request)                                       # one row per order (audit.also), none for the request itself
    return {**out, "sent": sent}
