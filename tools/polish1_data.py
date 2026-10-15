r"""polish1_data.py — D72: the demo data changes of branch polish1, once, through the database (guarded):

1. Item 9: the Coimbatore Head office demo user `commissioner` becomes `coimbatore.commissioner` ("Coimbatore
   Commissioner (demo)"); its sessions end; the git-ignored data/org/demo_users.local.json keeps its password under the
   new name. Audit rows are append-only: the old rows keep "commissioner"; one system note row records the rename.
2. Item 5: a new demo user north.electrical1 (Field, Engineering – Electrical, North; title "Junior Engineer
   (Electrical)", a placeholder to confirm with the corporation). Password random, only in the local file.
3. Item 2: the 9 Ward 29 demo work orders follow the chain: sent to North zone by the person who created them
   (Head office for the Electrical ones, North's zonal office for the Revenue ones), assigned by North Zonal; the three
   Electrical orders move to north.electrical1 (with their recorded visits, so the order and its visit name one person).
   Their timelines get the "Sent to zone" step at the creation time; one system note row records the change.

    backend\.venv\Scripts\python tools\polish1_data.py            (dry run: prints what it would do)
    backend\.venv\Scripts\python tools\polish1_data.py --apply

Refuses against the live project (and unless the database is the test project vasrdiqjlhksciwavbjw). Runs once: each
step checks whether it is already done. Passwords are never printed.
"""
import argparse
import json
import os
import secrets
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))

from app import audit, auth  # noqa: E402
from app.db import connect  # noqa: E402
from app.settings import Settings, points_at_live  # noqa: E402

TEST_REF = "vasrdiqjlhksciwavbjw"
SECRETS = os.path.join(ROOT, "data", "org", "demo_users.local.json")
OLD, NEW, NEW_NAME = "commissioner", "coimbatore.commissioner", "Coimbatore Commissioner (demo)"
ELEC = ("north.electrical1", "North Electrical 1 (demo)", "Junior Engineer (Electrical)", "field", "ccmc", "ccmc_north",
        "electrical")


def note_row(text, details, corp="ccmc", area=None, zone=None):
    return {"at": audit.now(), "user_id": None, "user_name": "system", "role": "system", "corporation_id": corp,
            "zone_id": None, "action": "system.note", "object_type": None, "object_id": None, "area": area,
            "area_corporation_id": corp if area else None, "area_zone_id": zone, "result": "ok",
            "details": audit.clean({"text": text, **details}), "client_hash": None, "review_event_id": None}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    s = Settings()
    if points_at_live(s.database_url, s.supabase_url) or TEST_REF not in (s.database_url or ""):
        sys.exit("refused: backend/.env does not point at the test project")
    with open(SECRETS, encoding="utf-8") as f:
        known = json.load(f)
    with connect() as c:
        ids = dict(c.execute("select username, id from users").fetchall())
        notes, todo = [], []
        # 1. the rename
        if OLD in ids and NEW not in ids:
            todo.append(f"rename {OLD} -> {NEW} ({NEW_NAME})")
        # 2. the Electrical Field user
        if ELEC[0] not in ids:
            todo.append(f"create {ELEC[0]} (Field, {auth.DEPARTMENT_NAME[ELEC[6]]}, North)")
        # 3. the demo work orders
        demo = c.execute("select id, number, department, created_by, assigned_to, assigned_by, visited_by, zone_assigned_by, "
                         "created_at from work_orders where demo order by id").fetchall()
        need_route = [r for r in demo if r[7] is None]
        if need_route:
            todo.append(f"demo work orders: {len(need_route)} to route through North zone")
        print("to do:", todo or "nothing (already applied)")
        if not todo or not a.apply:
            if todo:
                print("dry run (add --apply to write)")
            return
        v = audit.verify(c)
        print(f"before: audit chain {'intact' if v['intact'] else 'BROKEN'}, {v['checked']} entries")
        if not v["intact"]:
            sys.exit("the audit chain is broken: nothing written")
        with c.transaction():
            if OLD in ids and NEW not in ids:
                c.execute("update users set username = %s, name = %s where username = %s", (NEW, NEW_NAME, OLD))
                c.execute("delete from sessions where user_id = %s", (ids[OLD],))
                ids[NEW] = ids.pop(OLD)
                known[NEW] = known.pop(OLD)
                notes.append(note_row(f"renamed the demo user {OLD} to {NEW} ({NEW_NAME}); earlier log rows keep the "
                                      f"old name", {"old_username": OLD, "new_username": NEW, "user_id": ids[NEW]}))
            if ELEC[0] not in ids:
                pw = secrets.token_urlsafe(12)
                ids[ELEC[0]] = c.execute("""insert into users (username, name, title, role, corporation_id, zone_id, password_hash,
                                            department) values (%s, %s, %s, %s, %s, %s, %s, %s) returning id""",
                                         (*ELEC[:6], auth.hash_password(pw), ELEC[6])).fetchone()[0]
                known[ELEC[0]] = {"password": pw, "role": "Field", "corporation": "ccmc", "zone": "ccmc_north",
                                  "department": ELEC[6]}
                notes.append(note_row(f"created the demo user {ELEC[0]} (Field, Engineering – Electrical, North zone)",
                                      {"username": ELEC[0], "department": ELEC[6]}, area="ward29", zone="ccmc_north"))
            if need_route:
                zonal, elec = ids["north.zonal"], ids[ELEC[0]]
                names = dict(c.execute("select id, name from users").fetchall())
                for wid, number, dept, created_by, assigned_to, assigned_by, visited_by, _, created_at in need_route:
                    to = elec if dept == "electrical" else assigned_to
                    c.execute("""update work_orders set zone_assigned_by = created_by, zone_assigned_at = created_at,
                                 assigned_by = %s, assigned_to = %s,
                                 visited_by = case when visited_by is null then null else %s end where id = %s""",
                              (zonal, to, to, wid))
                    # the timeline: "Sent to North zone" right after Created, by the creator
                    first = c.execute("select at from work_order_events where work_order_id = %s and action = 'created'",
                                      (wid,)).fetchone()
                    c.execute("""insert into work_order_events (work_order_id, at, user_id, user_name, action, from_status,
                                 to_status, details) values (%s, %s, %s, %s, 'sent_to_zone', 'open', 'zone', %s)""",
                              (wid, first[0] if first else created_at, created_by, names.get(created_by),
                               json.dumps({"zone": "North", "demo_reroute": True})))
                    c.execute("""update work_order_events set user_id = %s, user_name = %s, from_status = 'zone',
                                 details = details || jsonb_build_object('assigned_to_id', %s::int)
                                 where work_order_id = %s and action = 'assigned'""", (zonal, names[zonal], to, wid))
                    if dept == "electrical":
                        c.execute("""update work_order_events set user_id = %s, user_name = %s
                                     where work_order_id = %s and action = 'visited'""", (elec, names[elec], wid))
                elec_nums = [r[1] for r in need_route if r[2] == "electrical"]
                notes.append(note_row(
                    f"re-routed the {len(need_route)} Ward 29 demo work orders through North zone (assigned by North Zone "
                    f"AC (demo)); {', '.join(elec_nums)} moved to {ELEC[0]} with their recorded visits",
                    {"orders": [r[1] for r in need_route], "electrical_moved": elec_nums},
                    area="ward29", zone="ccmc_north"))
            for row in notes:
                rid = audit.append(c, row)
                print(f"audit row {rid}: {audit.sentence(row)}")
        v = audit.verify(c)
        print(f"after: audit chain {'intact' if v['intact'] else 'BROKEN'}, {v['checked']} entries")
    with open(SECRETS + ".tmp", "w", encoding="utf-8") as f:
        json.dump(known, f, indent=1)
    os.replace(SECRETS + ".tmp", SECRETS)
    print("done:", todo, f"(passwords only in {os.path.relpath(SECRETS, ROOT)}, git-ignored)")


if __name__ == "__main__":
    main()
