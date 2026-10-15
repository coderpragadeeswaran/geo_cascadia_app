r"""geo_admin_data.py — geo-admin: the demo data of branch geo-admin, once, through the database (guarded):

1. the Platform admin demo user `platform.admin` ("Platform admin (demo)", role platform, no corporation): a random
   strong password (the rule of auth.password_problem), kept only in the git-ignored data/org/demo_users.local.json;
2. the wards the North Field demo users cover (Settings can change them): north.field1 (Revenue) Wards 29 and 30,
   north.electrical1 (Engineering – Electrical) Ward 29 only — so an Electrical finding in Ward 30 shows the
   "Needs a person" fallback.
One system note row in the audit log per step. Passwords are never printed.

    backend\.venv\Scripts\python tools\geo_admin_data.py            (dry run)
    backend\.venv\Scripts\python tools\geo_admin_data.py --apply

Refuses unless backend/.env points at the test project vasrdiqjlhksciwavbjw (and not the live one). Runs once: each
step checks whether it is already done.
"""
import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))

from app import audit, auth  # noqa: E402
from app.db import connect  # noqa: E402
from app.settings import Settings, points_at_live  # noqa: E402

TEST_REF = "vasrdiqjlhksciwavbjw"
SECRETS = os.path.join(ROOT, "data", "org", "demo_users.local.json")
PLATFORM = ("platform.admin", "Platform admin (demo)", "Platform admin")
WARDS = {"north.field1": ["ccmc_w029", "ccmc_w030"], "north.electrical1": ["ccmc_w029"]}


def note_row(text, details, corp=None):
    return {"at": audit.now(), "user_id": None, "user_name": "system", "role": "system", "corporation_id": corp,
            "zone_id": None, "action": "system.note", "object_type": None, "object_id": None, "area": None,
            "area_corporation_id": corp, "area_zone_id": None, "result": "ok",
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
        have = {u: sorted(r[0] for r in c.execute("select ward_id from user_wards where user_id = %s", (ids[u],)))
                for u in WARDS if u in ids}
        todo = []
        if PLATFORM[0] not in ids:
            todo.append(f"create {PLATFORM[0]} (Platform admin)")
        for u, ws in WARDS.items():
            if have.get(u) != sorted(ws):
                todo.append(f"{u} covers {', '.join(w.split('_w')[1].lstrip('0') for w in ws)}")
        print("to do:", todo or "nothing (already applied)")
        if not todo or not a.apply:
            if todo:
                print("dry run (add --apply to write)")
            return
        v = audit.verify(c)
        if not v["intact"]:
            sys.exit("the audit chain is broken: nothing written")
        notes = []
        with c.transaction():
            if PLATFORM[0] not in ids:
                pw = auth.temporary_password()
                assert auth.password_problem(pw, PLATFORM[0]) is None
                ids[PLATFORM[0]] = c.execute("""insert into users (username, name, title, role, corporation_id, zone_id,
                                                password_hash) values (%s, %s, %s, 'platform', null, null, %s) returning id""",
                                             (*PLATFORM, auth.hash_password(pw))).fetchone()[0]
                known[PLATFORM[0]] = {"password": pw, "role": "Platform admin"}
                notes.append(note_row(f"created the demo user {PLATFORM[0]} (Platform admin: lists corporations, adds a city "
                                      "and its first Head office user; sees no findings)", {"username": PLATFORM[0]}))
            for u, ws in WARDS.items():
                if have.get(u) == sorted(ws):
                    continue
                c.execute("delete from user_wards where user_id = %s", (ids[u],))
                for w in ws:
                    c.execute("insert into user_wards (user_id, ward_id) values (%s, %s)", (ids[u], w))
                nums = ", ".join(w.split("_w")[1].lstrip("0") for w in ws)
                notes.append(note_row(f"set the demo wards of {u}: Ward{'s' if len(ws) > 1 else ''} {nums}", {"username": u}, "ccmc"))
            for n in notes:
                rid = audit.append(c, n)
                print(f"audit row {rid}: {audit.sentence(n)}")
        v = audit.verify(c)
        print(f"after: audit chain {'intact' if v['intact'] else 'BROKEN'}, {v['checked']} entries")
    tmp = SECRETS + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(known, f, indent=2)
        f.write("\n")
    os.replace(tmp, SECRETS)
    print("data/org/demo_users.local.json updated (passwords not printed)")


if __name__ == "__main__":
    main()
