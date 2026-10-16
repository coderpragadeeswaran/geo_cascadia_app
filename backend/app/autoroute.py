"""geo-admin: automatic work-order routing by ward + department. Exact rules only:

1. the finding's ward = its placement (backend/app/placement.py: point in ward / longest length in ward);
2. the order's zone = that ward's zone (the Gazette list); Head office may still send it to another zone;
3. the order goes to THE active Field user of that zone and the order's department who covers that ward
   (users <-> wards set in Settings): exactly one such person -> assigned, labelled "auto: Ward 29 · Revenue";
4. nobody, or more than one person, or no ward for the finding -> nobody is chosen: the order waits in the zonal office's
   "Needs a person" list with the reason in one sentence. Never a "best guess" (no load balancing, no nearest person).
The zonal office can always (re-)assign by hand; that replaces the label with "chosen by <name>".
5. D74, the border rule: a finding within placement.BORDER_M of another ward, or with an approximate position, is not
   routed at all: "On the Ward 29 / Ward 30 border — confirm ward" (or "Approximate position — confirm ward"). It waits in
   "Needs a person" until the zonal office picks the ward (one click, logged); the rule above then runs on that ward.
"""
from . import auth
from .placement import BORDER_M

NO_WARD = {"outside every ward": "it lies outside every ward of the corporation",
           "no ward boundaries": "this corporation has no ward boundaries yet"}


def finding_ward(c, area, object_type, object_id):
    """(ward_id, zone_id, ward number, rule, confirm) of a finding, or (None, None, None, why, None). `confirm` (D74): None,
    or {"kind": "border" | "approximate", "wards": [ward ids, by number], "text": "On the Ward 29 / Ward 30 border — …"}"""
    r = c.execute("""select p.ward_id, p.zone_id, w.number, p.rule, p.border_ward_id, bw.number, p.approximate
                     from placements p left join wards w on w.id = p.ward_id left join wards bw on bw.id = p.border_ward_id
                     where p.area_slug = %s and p.object_type = %s and p.object_id = %s""",
                  (area, object_type, object_id)).fetchone()
    if not r:
        return None, None, None, "not placed yet", None
    return r[0], r[1], r[2], r[3], confirm_of(r[0], r[2], r[4], r[5], r[6])


def ward_no(ward_id):
    """'ccmc_w029' -> 29"""
    try:
        return int(str(ward_id).rsplit("_w", 1)[1])
    except (IndexError, ValueError):
        return None


def confirm_of(ward_id, number, border_id, border_no, approximate):
    """D74: does a person have to confirm this finding's ward? (exact rule, no score)"""
    if ward_id is None:
        return None
    if approximate:
        wards = sorted({ward_id} | ({border_id} if border_id else set()), key=lambda w: ward_no(w) or 0)
        return {"kind": "approximate", "wards": wards, "text": "Approximate position — confirm ward"}
    if border_id:
        a, b = sorted([(number, ward_id), (border_no, border_id)])
        return {"kind": "border", "wards": [a[1], b[1]], "text": f"On the Ward {a[0]} / Ward {b[0]} border — confirm ward"}
    return None


def confirm_sentence(conf):
    """the order's "Needs a person" line for a finding whose ward must be confirmed"""
    names = " or ".join(f"Ward {ward_no(w)}" for w in conf["wards"])
    why = (f"it lies within {BORDER_M:g} m of the ward border" if conf["kind"] == "border"
           else "its position is approximate (read from a sign)")
    return f"{conf['text']}: {why}. Choose the ward ({names}); the order then goes to the person who covers it."


def choose(c, org, zone_id, ward_id, ward_no, rule, dept_id):
    """{"assignee", "assignee_name", "route_rule", "needs_person", "candidates"} for one order (nothing is written)"""
    dname = auth.DEPARTMENT_NAME.get(dept_id, dept_id)
    zname = (org.zones.get(zone_id) or {}).get("name") or "this"
    if ward_id is None:
        why = NO_WARD.get(rule, "its ward is not known")
        return {"assignee": None, "assignee_name": None, "candidates": 0, "route_rule": f"needs a person: no ward",
                "needs_person": f"No ward for this finding: {why}. Choose a person."}
    rows = c.execute("""select u.id, u.name from users u join user_wards uw on uw.user_id = u.id
                        where uw.ward_id = %s and u.role = 'field' and u.active and u.zone_id = %s and u.department = %s
                        order by u.name""", (ward_id, zone_id, dept_id)).fetchall()
    if len(rows) == 1:
        return {"assignee": rows[0][0], "assignee_name": rows[0][1], "candidates": 1,
                "route_rule": f"auto: Ward {ward_no} · {dname}", "needs_person": None}
    if not rows:
        return {"assignee": None, "assignee_name": None, "candidates": 0, "route_rule": f"needs a person: Ward {ward_no} · {dname}",
                "needs_person": f"Nobody in {zname} zone covers Ward {ward_no} for {dname}. Choose a person, or give someone "
                                f"Ward {ward_no} in Settings."}
    names = ", ".join(r[1] for r in rows)
    return {"assignee": None, "assignee_name": None, "candidates": len(rows), "route_rule": f"needs a person: Ward {ward_no} · {dname}",
            "needs_person": f"{len(rows)} people cover Ward {ward_no} for {dname} ({names}). Choose one."}
