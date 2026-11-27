r"""zone_user_passwords.py — D84: give the 11 zone demo users of migration 023 (East / West / Central zonal offices;
Revenue and Electrical field staff of South, East, West and Central) a password, the same way as the other demo users
(tools/seed_org.py): random, stored only as a bcrypt hash in the database, written in clear only to the git-ignored
data/org/demo_users.local.json. Only users whose password is still migration 023's unusable placeholder are touched.
Never asked to change it (like every demo account). One system note row in the audit log. Passwords are never printed.

    backend\.venv\Scripts\python tools\zone_user_passwords.py            (dry run)
    backend\.venv\Scripts\python tools\zone_user_passwords.py --apply

Refuses unless backend/.env points at the test project vasrdiqjlhksciwavbjw (and not the live one).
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
PLACEHOLDER = "!demo-no-sign-in%"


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
        rows = c.execute("""select id, username, role, corporation_id, zone_id, department from users
                            where password_hash like %s order by id""", (PLACEHOLDER,)).fetchall()
        print("users without a usable password:", [r[1] for r in rows] or "none")
        if not rows or not a.apply:
            if rows:
                print("dry run (add --apply to write)")
            return
        if not audit.verify(c)["intact"]:
            sys.exit("the audit chain is broken: nothing written")
        with c.transaction():
            for uid, uname, role, corp, zone, dept in rows:
                pw = secrets.token_urlsafe(12)
                c.execute("update users set password_hash = %s, active = true, must_change_password = false where id = %s",
                          (auth.hash_password(pw), uid))
                known[uname] = {"password": pw, "role": auth.ROLE_LABEL[role], "corporation": corp, "zone": zone,
                                **({"department": dept} if dept else {})}
            note = {"at": audit.now(), "user_id": None, "user_name": "system", "role": "system", "corporation_id": "ccmc",
                    "zone_id": None, "action": "system.note", "object_type": None, "object_id": None, "area": None,
                    "area_corporation_id": "ccmc", "area_zone_id": None, "result": "ok",
                    "details": audit.clean({"text": f"gave the {len(rows)} zone demo users a password (kept outside the "
                                                    "app, like the other demo users)",
                                            "usernames": ", ".join(r[1] for r in rows)}),
                    "client_hash": None, "review_event_id": None}
            print(f"audit row {audit.append(c, note)}")
        print(f"after: audit chain {'intact' if audit.verify(c)['intact'] else 'BROKEN'}")
    tmp = SECRETS + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(known, f, indent=1)
        f.write("\n")
    os.replace(tmp, SECRETS)
    print(f"{len(rows)} passwords set; data/org/demo_users.local.json updated (passwords not printed)")


if __name__ == "__main__":
    main()
