"""D71: work orders and the Revenue notice list; the two D70 follow-up fixes (Part 1).

Work orders made here are test orders (the API marks them is_test: the test client), on Ward 29 objects that have no
open order (the demo set is never touched), and are deleted at the end with their uploaded photos."""
import io
import json
from datetime import date, timedelta

import pytest

pytestmark = pytest.mark.usefixtures("manual_routing")      # geo-admin: these tests check the chain by hand

from app import audit, storage
from app.workorders import IST, today

W29 = "ward29"
HEAD, HEAD_T = "pytest.head.ccmc", "pytest.head.tcmc"
ZN, ZS = "pytest.zonal.north", "pytest.zonal.south"
FN, FN2, FS = "pytest.field.north", "pytest.field.north2", "pytest.field.south"
FE, FT = "pytest.field.north.elec", "pytest.field.north.tp"      # D72: North's Electrical / Town Planning Field users


def jpeg(text="pytest field photo"):
    from PIL import Image, ImageDraw
    im = Image.new("RGB", (64, 48), (40, 60, 90))
    ImageDraw.Draw(im).text((2, 2), text[:8], fill=(255, 255, 255))
    b = io.BytesIO()
    im.save(b, "JPEG")
    return b.getvalue()


def flush(online):
    assert online.app.state.audit.flush(20)


def mark(online):
    flush(online)
    with online.app.state.data.pool.connection() as c:
        return c.execute("select coalesce(max(id), 0) from audit_events").fetchone()[0]


def rows_since(online, m):
    flush(online)
    with online.app.state.data.pool.connection() as c:
        rows = c.execute(f"select {', '.join(audit.COLS)} from audit_events where id > %s and user_name like 'pytest.%%' "
                         "order by id", (m,)).fetchall()
    return [dict(zip(audit.COLS, r)) for r in rows]


def uid(online, username):
    with online.app.state.data.pool.connection() as c:
        return c.execute("select id from users where username = %s", (username,)).fetchone()[0]


@pytest.fixture(scope="module")
def wo(online):
    """objects to use (no open order on them now) and the clean-up of every test order + its photo"""
    b, _ = online.app.state.data.read(lambda s: s.bundle(W29))
    with online.app.state.data.pool.connection() as c:
        busy = {(t, i) for t, i in c.execute("select object_type, object_id from work_orders where area_slug = %s "
                                             "and status not in ('closed', 'no_issue')", (W29,)).fetchall()}
    free = lambda t, i: (t, i) not in busy
    blds = [x for x in reversed(b["buildings"]) if free("building", x["id"])]
    pools = {
        "no_record": [x["id"] for x in blds if x["match_status"] == "no_record"],
        "extra_floor": [x["id"] for x in blds if "extra_floor" in (x.get("discrepancies") or [])],
        "matched": [x["id"] for x in blds if x["match_status"] == "matched"],
        "asset": [x["id"] for x in reversed(b["assets"]) if (x.get("register") or {}).get("status") == "unrecorded_asset"
                  and free("asset", x["id"])],
        "gap": [x["id"] for x in reversed(b["streetlight_gaps"]) if free("dark_stretch", x["id"])],
    }
    yield pools
    with online.app.state.data.pool.connection() as c:
        photos = [r[0] for r in c.execute("select field_photo from work_orders where is_test and field_photo is not null")]
        c.execute("delete from work_orders where is_test")
    for p in photos:
        storage.delete_object(online.app.state.settings, p)


def take(wo, k):
    assert wo[k], f"no free {k} object left in Ward 29"
    return wo[k].pop(0)


def create(online, user, wo_or_id, kind="no_record", **kw):
    oid = take(wo_or_id, kind) if isinstance(wo_or_id, dict) else wo_or_id
    otype = {"asset": "asset", "gap": "dark_stretch"}.get(kind, "building")
    return online.as_user(user).post("/workorders", json={"area": W29, "object_type": otype, "object_id": oid, **kw})


def visit(online, user, wid, result="confirmed", photo=True, note="pytest"):
    files = {"photo": ("visit.jpg", jpeg(), "image/jpeg")} if photo else None
    return online.as_user(user).post(f"/workorders/{wid}/visit", data={"result": result, "note": note}, files=files)


# ------------------------------------------------------------------------------------------------ roles and zones
def test_roles_and_zones_for_every_action(online, wo):
    fn, fn2, fs = uid(online, FN), uid(online, FN2), uid(online, FS)
    # create: Head office (any zone of its corporation) and Zonal office (own zone) only
    assert create(online, FN, wo).status_code == 403
    assert create(online, ZS, wo).status_code == 403                           # Ward 29 is in North
    assert create(online, HEAD_T, wo).status_code == 403                       # another corporation
    assert online.anonymous().post("/workorders", json={"area": W29, "object_type": "building", "object_id": "x"}).status_code == 401
    r = create(online, ZN, wo)
    assert r.status_code == 200, r.text
    a = r.json()
    assert a["number"].startswith("WO-N-") and a["zone_name"] == "North" and a["department"] == "revenue"
    assert a["status"] == "zone" and a["due_date"] == (today() + timedelta(days=7)).isoformat()   # D72: with the zone office
    r = create(online, HEAD, wo, kind="gap")
    assert r.status_code == 200 and r.json()["department"] == "electrical"
    assert r.json()["due_date"] == (today() + timedelta(days=14)).isoformat()
    assert r.json()["priority"] in ("High", "Medium", "Low") and r.json()["priority_source"] == "lighting priority"
    wid = a["id"]
    # read one: Head / Zonal North yes; Zonal South, another corporation, an unassigned Field user no
    assert online.as_user(HEAD).get(f"/workorders/{wid}").status_code == 200
    assert online.as_user(ZN).get(f"/workorders/{wid}").status_code == 200
    for u in (ZS, HEAD_T, FN, FN2):
        assert online.as_user(u).get(f"/workorders/{wid}").status_code == 403, u
    # assign (D72): only the zonal office of the order's zone, only to an active Field user of that zone and department
    assert online.as_user(FN).post(f"/workorders/{wid}/assign", json={"user_id": fn}).status_code == 403
    assert online.as_user(ZS).post(f"/workorders/{wid}/assign", json={"user_id": fn}).status_code == 403
    assert online.as_user(HEAD).post(f"/workorders/{wid}/assign", json={"user_id": fn}).status_code == 403  # Head: zones only
    assert online.as_user(ZN).post(f"/workorders/{wid}/assign", json={"user_id": fs}).status_code == 403    # South user
    assert online.as_user(ZN).post(f"/workorders/{wid}/assign", json={"user_id": uid(online, ZN)}).status_code == 422
    r = online.as_user(ZN).post(f"/workorders/{wid}/assign", json={"user_id": fn})
    assert r.status_code == 200 and r.json()["status"] == "assigned" and r.json()["assigned_to"]["id"] == fn
    # Field: sees only its own; the visit only by the assignee; never Head / Zonal
    mine = online.as_user(FN).get("/workorders").json()["rows"]
    assert wid in [x["id"] for x in mine] and all(x["assigned_to"]["id"] == fn for x in mine)
    assert wid not in [x["id"] for x in online.as_user(FN2).get("/workorders").json()["rows"]]
    assert online.as_user(FN).get(f"/workorders/{wid}").status_code == 200
    assert visit(online, HEAD, wid).status_code == 403
    assert visit(online, FN2, wid).status_code == 403
    # Field can open the order's building and its evidence photo, nothing else; no owner names anywhere
    bid = a["object_id"]
    assert online.as_user(FN).get(f"/buildings/{W29}/{bid}").status_code == 200
    assert online.as_user(FN2).get(f"/buildings/{W29}/{bid}").status_code == 403
    body = online.as_user(FN).get(f"/workorders/{wid}").text + online.as_user(FN).get("/workorders").text
    assert "Owner 0" not in body and "owner_name" not in body
    # status changes and the due date: Head / Zonal only
    assert online.as_user(FN).post(f"/workorders/{wid}/status", json={"to": "no_issue"}).status_code == 403
    assert online.as_user(FN).patch(f"/workorders/{wid}", json={"due_date": (today() + timedelta(days=3)).isoformat()}).status_code == 403
    assert online.as_user(ZS).patch(f"/workorders/{wid}", json={"due_date": (today() + timedelta(days=3)).isoformat()}).status_code == 403
    # the notice list and its exports: Head / Zonal (own zone), never Field
    assert online.as_user(FN).get("/workorders/notices").status_code == 403
    assert online.as_user(FN).get("/workorders/notices.pdf").status_code == 403
    assert online.as_user(ZS).get("/workorders/notices", params={"zone": "ccmc_north"}).status_code == 403
    assert online.as_user(HEAD_T).get("/workorders/notices", params={"zone": "ccmc_north"}).status_code == 403
    assert online.as_user(HEAD).get("/workorders/notices", params={"zone": "ccmc_north"}).status_code == 200
    assert online.as_user(ZN).get("/workorders/notices").json()["zone_id"] == "ccmc_north"
    # the map layer: Head / Zonal of the area only
    assert online.as_user(FN).get("/workorders/map", params={"area": W29}).status_code == 403
    assert online.as_user(ZS).get("/workorders/map", params={"area": W29}).status_code == 403
    assert wid in [o["id"] for o in online.as_user(ZN).get("/workorders/map", params={"area": W29}).json()["orders"]]
    # lists by role: Zonal South sees none of North's
    assert wid not in [x["id"] for x in online.as_user(ZS).get("/workorders").json()["rows"]]
    assert wid not in [x["id"] for x in online.as_user(HEAD_T).get("/workorders").json()["rows"]]


def test_nothing_to_act_on_is_refused(online, wo):
    assert create(online, HEAD, take(wo, "matched")).status_code == 422
    r = online.as_user(HEAD).post("/workorders", json={"area": W29, "object_type": "building",
                                                       "object_id": take(wo, "no_record"), "department": "electrical"})
    assert r.status_code == 422                                                 # Electrical doesn't take a register finding


# ------------------------------------------------------------------------------------------------ duplicates
def test_one_open_order_per_object(online, wo):
    oid = take(wo, "no_record")
    r1 = create(online, HEAD, oid)
    assert r1.status_code == 200
    r2 = create(online, ZN, oid)
    assert r2.status_code == 409 and r1.json()["number"] in r2.json()["detail"]
    pv = online.as_user(HEAD).post("/workorders/bulk", json={"area": W29, "preview": True,
                                                             "items": [{"object_type": "building", "object_id": oid}]}).json()
    assert pv["will_create"] == 0 and pv["skipped_duplicates"] == 1 and pv["skipped"][0]["existing"] == r1.json()["number"]
    # closed without action -> a new order may be opened
    assert online.as_user(HEAD).post(f"/workorders/{r1.json()['id']}/status", json={"to": "no_issue"}).status_code == 200
    r3 = create(online, HEAD, oid)
    assert r3.status_code == 200 and r3.json()["number"] != r1.json()["number"]


def test_bulk_preview_then_create(online, wo):
    ids = [take(wo, "no_record"), take(wo, "extra_floor")]
    dup = take(wo, "no_record")
    assert create(online, HEAD, dup).status_code == 200
    items = [{"object_type": "building", "object_id": i} for i in ids + [dup, take(wo, "matched")]] + \
            [{"object_type": "dark_stretch", "object_id": take(wo, "gap")}]
    m = mark(online)
    pv = online.as_user(ZN).post("/workorders/bulk", json={"area": W29, "items": items, "preview": True}).json()
    assert pv["preview"] and pv["will_create"] == 3 and pv["skipped_duplicates"] == 1 and pv["skipped_nothing"] == 1
    assert {d["id"]: d["n"] for d in pv["by_department"]} == {"revenue": 2, "electrical": 1}
    assert rows_since(online, m) == []                                          # a preview is not an action
    with online.app.state.data.pool.connection() as c:
        before = c.execute("select count(*) from work_orders").fetchone()[0]
    r = online.as_user(ZN).post("/workorders/bulk", json={"area": W29, "items": items, "preview": False})
    assert r.status_code == 200 and len(r.json()["created"]) == 3
    with online.app.state.data.pool.connection() as c:
        assert c.execute("select count(*) from work_orders").fetchone()[0] == before + 3
    rows = rows_since(online, m)
    assert [(x["action"], x["result"]) for x in rows] == [("workorder.bulk_create", "ok")]
    assert rows[0]["details"]["count"] == 3 and rows[0]["details"]["skipped_duplicates"] == 1
    assert online.as_user(ZS).post("/workorders/bulk", json={"area": W29, "items": items, "preview": True}).status_code == 403
    assert online.as_user(FN).post("/workorders/bulk", json={"area": W29, "items": items, "preview": True}).status_code == 403


# ------------------------------------------------------------------------------------------------ status transitions
def _assigned(online, wo, kind="no_record", user=None):
    """D72: Head office sends it to North; North's zonal office assigns its Field user of the order's department"""
    r = create(online, HEAD, wo, kind=kind)
    assert r.status_code == 200 and r.json()["status"] == "zone", r.text
    user = user or (FE if kind in ("gap", "asset") else FN)
    r = online.as_user(ZN).post(f"/workorders/{r.json()['id']}/assign", json={"user_id": uid(online, user)})
    assert r.status_code == 200 and r.json()["status"] == "assigned", r.text
    return r.json()["id"]


def test_status_transitions(online, wo):
    st = lambda wid, to, u=ZN: online.as_user(u).post(f"/workorders/{wid}/status", json={"to": to})
    # open: no visit (not assigned), no jump to notice / fixed / closed
    r = create(online, HEAD, wo)
    wid = r.json()["id"]
    for to in ("notice_drafted", "fixed", "closed"):
        assert st(wid, to).status_code == 409, to
    assert visit(online, FN, wid).status_code == 403                            # not assigned to FN
    # Revenue: assigned -> visited (confirmed) -> notice drafted -> closed; no "fixed" for Revenue
    wid = _assigned(online, wo)
    assert st(wid, "closed").status_code == 409 and st(wid, "notice_drafted").status_code == 409
    r = visit(online, FN, wid)
    assert r.status_code == 200 and r.json()["status"] == "visited" and r.json()["field_result"] == "confirmed"
    assert visit(online, FN, wid).status_code == 409                            # visited twice
    assert online.as_user(ZN).post(f"/workorders/{wid}/assign", json={"user_id": uid(online, FN2)}).status_code == 409
    assert st(wid, "fixed").status_code == 409
    r = st(wid, "notice_drafted")
    assert r.status_code == 200 and r.json()["notice_no"].startswith("RN-N-")
    assert date.fromisoformat(r.json()["objection_due"]) == date.fromisoformat(r.json()["notice_date"]) + timedelta(days=15)
    assert st(wid, "no_issue").status_code == 409
    assert st(wid, "closed").status_code == 200
    assert online.as_user(HEAD).patch(f"/workorders/{wid}", json={"due_date": (today() + timedelta(days=9)).isoformat()}).status_code == 409
    assert online.as_user(ZN).post(f"/workorders/{wid}/assign", json={"user_id": None}).status_code == 409
    tl = online.as_user(HEAD).get(f"/workorders/{wid}").json()["timeline"]
    assert [e["action"] for e in tl] == ["created", "sent_to_zone", "assigned", "visited", "notice_drafted", "closed"]
    # a result other than "confirmed" never becomes a notice; it closes as "no issue found"
    wid = _assigned(online, wo)
    assert visit(online, FN, wid, result="not_found").status_code == 200
    assert st(wid, "notice_drafted").status_code == 409
    assert st(wid, "no_issue").json()["status"] == "no_issue"
    # Electrical: visited -> fixed -> closed; never a notice
    wid = _assigned(online, wo, kind="gap")
    assert visit(online, FE, wid).status_code == 200
    assert st(wid, "notice_drafted").status_code == 409
    assert st(wid, "fixed").json()["status"] == "fixed"
    assert st(wid, "closed").json()["status"] == "closed"
    # Town Planning (optional, extra floor / use change): visited -> closed
    r = online.as_user(HEAD).post("/workorders", json={"area": W29, "object_type": "building", "department": "town_planning",
                                                       "object_id": take(wo, "extra_floor")})
    assert r.status_code == 200 and r.json()["department"] == "town_planning" and r.json()["kind"] == "extra_floor"
    wid = r.json()["id"]
    assert online.as_user(ZN).post(f"/workorders/{wid}/assign", json={"user_id": uid(online, FT)}).status_code == 200
    r = online.as_user(FT).post(f"/workorders/{wid}/visit", data={"result": "different", "details": '{"floors": 3}'},
                                files={"photo": ("visit.jpg", jpeg(), "image/jpeg")})
    assert r.status_code == 200 and r.json()["field_details"] == {"floors": 3}
    assert st(wid, "fixed").status_code == 409 and st(wid, "notice_drafted").status_code == 409
    assert st(wid, "closed").json()["status"] == "closed"
    assert online.as_user(HEAD).post(f"/workorders/{wid}/status", json={"to": "visited"}).status_code == 422


def test_photo_is_required_for_visited(online, wo):
    wid = _assigned(online, wo)
    r = visit(online, FN, wid, photo=False)
    assert r.status_code == 422 and "photo is required" in r.json()["detail"]
    r = online.as_user(FN).post(f"/workorders/{wid}/visit", data={"result": "confirmed"},
                                files={"photo": ("x.txt", b"not an image", "text/plain")})
    assert r.status_code == 415
    assert online.as_user(FN).post(f"/workorders/{wid}/visit", data={"result": "maybe"},
                                   files={"photo": ("v.jpg", jpeg(), "image/jpeg")}).status_code == 422
    assert online.as_user(HEAD).get(f"/workorders/{wid}").json()["status"] == "assigned"   # nothing recorded
    r = online.as_user(FN).post(f"/workorders/{wid}/visit", data={"result": "confirmed", "gps_lat": "11.03", "gps_lon": "76.97",
                                                                    "gps_accuracy_m": "8"},
                                files={"photo": ("v.jpg", jpeg(), "image/jpeg")})
    assert r.status_code == 200 and r.json()["has_photo"] and r.json()["gps"]["lat"] == 11.03
    u = online.as_user(ZN).get(f"/workorders/{wid}/photo").json()
    assert u["expires_in"] == 600 and "/storage/v1/object/sign/" in u["url"]


def test_overdue_is_computed_never_stored(online, wo):
    wid = _assigned(online, wo)
    assert online.as_user(HEAD).patch(f"/workorders/{wid}", json={"due_date": (today() - timedelta(days=1)).isoformat()}).status_code == 422
    with online.app.state.data.pool.connection() as c:                         # an old order: due yesterday
        c.execute("update work_orders set due_date = %s where id = %s", (today() - timedelta(days=1), wid))
    one = online.as_user(HEAD).get(f"/workorders/{wid}").json()
    assert one["overdue"] is True and one["status"] == "assigned"              # the status stays as stored
    lst = online.as_user(HEAD).get("/workorders", params={"overdue": "true"}).json()
    assert wid in [x["id"] for x in lst["rows"]] and all(x["overdue"] for x in lst["rows"]) and lst["counts"]["overdue"] >= 1
    with online.app.state.data.pool.connection() as c:                         # due today: not overdue yet
        c.execute("update work_orders set due_date = %s where id = %s", (today(), wid))
    assert online.as_user(HEAD).get(f"/workorders/{wid}").json()["overdue"] is False
    with online.app.state.data.pool.connection() as c:
        c.execute("update work_orders set due_date = %s where id = %s", (today() - timedelta(days=3), wid))
    assert online.as_user(HEAD).post(f"/workorders/{wid}/status", json={"to": "no_issue"}).status_code == 200
    assert online.as_user(HEAD).get(f"/workorders/{wid}").json()["overdue"] is False   # closed: never overdue
    with online.app.state.data.pool.connection() as c:
        assert "overdue" not in [r[0] for r in c.execute(
            "select column_name from information_schema.columns where table_name = 'work_orders'")]


# ------------------------------------------------------------------------------------------------ the notice list
def test_notice_list_only_confirmed_and_visited(online, wo):
    ok = _assigned(online, wo)
    nf = _assigned(online, wo)
    el = _assigned(online, wo, kind="gap")
    waiting = _assigned(online, wo)
    for wid, res, who in ((ok, "confirmed", FN), (nf, "not_found", FN), (el, "confirmed", FE)):
        assert visit(online, who, wid, result=res).status_code == 200
    doc = online.as_user(ZN).get("/workorders/notices").json()
    ids = [r["id"] for r in doc["rows"]]
    assert ok in ids and nf not in ids and el not in ids and waiting not in ids
    with online.app.state.data.pool.connection() as c:
        got = c.execute("select count(*) from work_orders where id = any(%s) and not (department = 'revenue' and status = 'visited' "
                        "and field_result = 'confirmed')", (ids,)).fetchone()[0]
    assert got == 0                                                             # every row: Revenue, Visited, confirmed
    row = next(r for r in doc["rows"] if r["id"] == ok)
    assert row["proposed"] and row["notice_date"] == today().isoformat()
    assert date.fromisoformat(row["objection_due"]) == date.fromisoformat(row["notice_date"]) + timedelta(days=15)
    assert row["assessment_source"] == "synthetic register (demo)" and row["evidence_link"].endswith(f"/#/workorders/{ok}")
    assert row["verified_by"] == FN and doc["header"] == "Draft — for officer review. Register data is synthetic (demo)."
    assert "owner" not in json.dumps(doc).lower()
    # draft: these become Notice drafted with their numbers; the ready list no longer has them
    m = mark(online)
    r = online.as_user(ZN).post("/workorders/notices/draft", json={"ids": [ok]})
    assert r.status_code == 200 and [d["id"] for d in r.json()["drafted"]] == [ok]
    assert r.json()["objection_due"] == (today() + timedelta(days=15)).isoformat()
    assert [(x["action"], x["details"]["count"]) for x in rows_since(online, m)] == [("workorder.notices_draft", 1)]
    assert ok not in [x["id"] for x in online.as_user(ZN).get("/workorders/notices").json()["rows"]]
    dr = next(x for x in online.as_user(ZN).get("/workorders/notices", params={"stage": "drafted"}).json()["rows"] if x["id"] == ok)
    assert not dr["proposed"] and dr["notice_no"] == r.json()["drafted"][0]["notice_no"]
    assert date.fromisoformat(dr["objection_due"]) == date.fromisoformat(dr["notice_date"]) + timedelta(days=15)
    # not ready -> refused, nothing drafted
    assert online.as_user(ZN).post("/workorders/notices/draft", json={"ids": [nf]}).status_code == 409
    assert online.as_user(HEAD).get(f"/workorders/{nf}").json()["status"] == "visited"


def test_notice_exports(online, wo):
    wid = _assigned(online, wo)
    assert visit(online, FN, wid).status_code == 200
    doc = online.as_user(ZN).get("/workorders/notices").json()
    m = mark(online)
    pdf = online.as_user(ZN).get("/workorders/notices.pdf")
    assert pdf.status_code == 200 and pdf.content[:5] == b"%PDF-" and pdf.headers["content-type"] == "application/pdf"
    assert 'filename="notice_list_ccmc_north_ready_' in pdf.headers["content-disposition"]
    x = online.as_user(HEAD).get("/workorders/notices.xlsx", params={"zone": "ccmc_north"})
    assert x.status_code == 200
    from openpyxl import load_workbook
    ws = load_workbook(io.BytesIO(x.content)).active
    assert ws["A1"].value == "Draft — for officer review. Register data is synthetic (demo)."
    head = next(i for i in range(1, ws.max_row + 1) if ws.cell(i, 1).value == "Notice no.")
    cols = [ws.cell(head, j).value for j in range(1, 11)]
    assert cols == ["Notice no.", "Work order", "Assessment no. (synthetic)", "Street", "Finding (plain words)",
                    "Field-verified by", "Verified on", "Evidence", "Notice date", "Objection due"]
    body = [[ws.cell(i, j).value for j in range(1, 11)] for i in range(head + 1, ws.max_row + 1)]
    assert len(body) == len(doc["rows"])
    mine = next(rw for rw in body if rw[1] == next(r["work_order"] for r in doc["rows"] if r["id"] == wid))
    r = next(r for r in doc["rows"] if r["id"] == wid)
    assert mine[0] == r["notice_no"] + " (proposed)" and mine[4] == r["finding"] and mine[5] == FN
    assert mine[8] == r["notice_date"] and mine[9] == r["objection_due"]
    assert mine[2] == (r["assessment_no"] or "— new (not in the register)")
    link = next(ws.cell(i, 8).hyperlink.target for i in range(head + 1, ws.max_row + 1) if ws.cell(i, 2).value == r["work_order"])
    assert link == r["evidence_link"]
    rows = rows_since(online, m)
    assert [(a["action"], a["details"]["format"]) for a in rows] == [("workorder.notices_export", "PDF"),
                                                                     ("workorder.notices_export", "Excel")]
    assert online.as_user(FN).get("/workorders/notices.xlsx").status_code == 403


# ------------------------------------------------------------------------------------------------ audit rows
def test_every_action_writes_one_audit_row(online, wo):
    fn = uid(online, FN)
    m = mark(online)
    r = create(online, ZN, wo)
    wid = r.json()["id"]
    got = rows_since(online, m)
    assert [(x["action"], x["result"], x["object_type"], x["object_id"], x["area"]) for x in got] == \
           [("workorder.create", "ok", "work_order", str(wid), W29)]
    assert got[0]["details"]["label"].startswith(r.json()["number"]) and got[0]["area_zone_id"] == "ccmc_north"
    steps = [
        ("workorder.assign", lambda: online.as_user(ZN).post(f"/workorders/{wid}/assign", json={"user_id": fn})),
        ("workorder.due", lambda: online.as_user(ZN).patch(f"/workorders/{wid}", json={"due_date": (today() + timedelta(days=5)).isoformat()})),
        ("workorder.visit", lambda: visit(online, FN, wid)),
        ("workorder.photo", lambda: online.as_user(ZN).get(f"/workorders/{wid}/photo")),
        ("workorder.status", lambda: online.as_user(ZN).post(f"/workorders/{wid}/status", json={"to": "no_issue"})),
    ]
    for action, call in steps:
        m = mark(online)
        assert call().status_code == 200, action
        got = rows_since(online, m)
        assert [(x["action"], x["result"], x["object_id"]) for x in got] == [(action, "ok", str(wid))], action
    with online.app.state.data.pool.connection() as c:
        vis = c.execute("select details from audit_events where action = 'workorder.visit' and object_id = %s",
                        (str(wid),)).fetchall()
    assert vis and vis[-1][0]["field_result"] == "confirmed" and "note" not in vis[-1][0]   # never the note text
    # a refused action is logged as denied, with what was tried
    m = mark(online)
    assert online.as_user(ZS).post(f"/workorders/{wid}/assign", json={"user_id": fn}).status_code == 403
    got = rows_since(online, m)
    assert [(x["action"], x["result"], x["user_name"]) for x in got] == [("workorder.assign", "denied", ZS)]
    assert audit.sentence(got[0]).endswith("— refused")
    # opening an order is reported by the app (checked like reading it); a plain GET writes nothing
    m = mark(online)
    assert online.as_user(ZN).get(f"/workorders/{wid}").status_code == 200
    assert rows_since(online, m) == []
    assert online.as_user(ZN).post("/audit/open", json={"kind": "work_order", "id": str(wid)}).status_code == 200
    assert online.as_user(FN2).post("/audit/open", json={"kind": "work_order", "id": str(wid)}).status_code == 403
    assert [(x["action"], x["result"]) for x in rows_since(online, m)] == [("object.open", "ok"), ("object.open", "denied")]


def test_test_orders_are_marked(online):
    with online.app.state.data.pool.connection() as c:
        n, test = c.execute("select count(*), count(*) filter (where is_test) from work_orders "
                            "where created_by in (select id from users where username like 'pytest.%%')").fetchone()
    assert n == test and n > 0


# ------------------------------------------------------------------------------------------------ Part 1
@pytest.mark.parametrize("text, ignored", [
    ("Businesses not in Overture", "not in overture"),
    ("Businesses also in Overture", "also in overture"),
    ("Shops in Overture Places", "in overture places"),
])
def test_removed_feature_words_apply_nothing(online, text, ignored):
    r = online.post("/query", json={"area": W29, "text": text}).json()
    u = r["understanding"]
    assert u["status"] == "partial" and ignored in u["ignored"] and u["accept"] is False
    assert u["removed"][0]["word"] == "overture"
    assert r["rows"] is None and r["total"] is None and r["groups"] is None     # nothing to apply


def test_removed_projection_word_is_unknown(online):
    r = online.post("/query", json={"area": W29, "text": "projected buildings for the whole city"}).json()
    assert r["understanding"]["status"] in ("partial", "not_understood") and r["rows"] is None
    assert "projected" in " ".join(r["understanding"]["ignored"])


def test_supported_questions_are_unchanged(online):
    r = online.post("/query", json={"area": W29, "text": "Businesses not in OpenStreetMap"}).json()
    assert (r.get("understanding") or {}).get("status", "ok") == "ok" and r["rows"] is not None
    r = online.post("/query", json={"area": W29, "text": "Show commercial buildings with more than two visible floors that do not have a matching property record"}).json()
    assert r["understanding"]["status"] == "ok" and r["total"] == 1


def test_the_log_records_its_own_change(online):
    with online.app.state.data.pool.connection() as c:
        rows = c.execute("select user_name, role, action, result, details, is_test from audit_events "
                         "where action = 'audit.mark_test'").fetchall()
        v = audit.verify(c)
    assert len(rows) == 1
    user, role, action, result, d, is_test = rows[0]
    assert (user, role, result, is_test) == ("system", "system", "ok", False)
    assert d["rows_marked"] == 88 and d["trigger"] == "trigger paused for one statement"
    assert "08:08:00" in d["time_window"] and "08:09:17" in d["time_window"]
    assert audit.ACTION_LABEL[action] == "audit rows marked as test"
    assert v["intact"], v["first_broken"]
    # visible to Head office (no corporation), not to Zonal office
    h = online.as_user(HEAD).get("/audit", params={"action": "audit.mark_test"}).json()
    z = online.as_user(ZN).get("/audit", params={"action": "audit.mark_test"}).json()
    assert h["total"] == 1 and "system marked 88 audit rows as test" in h["rows"][0]["what"] and z["total"] == 0
