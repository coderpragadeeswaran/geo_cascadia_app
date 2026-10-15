r"""seed_org.py — D69: load data/org/zones.json (corporations, zones, area -> zone) into the database and create the demo
users. Passwords are random, stored only as bcrypt hashes in the database and written in clear to the git-ignored
data/org/demo_users.local.json (never in the repo). A second run changes nothing unless the file changed (zones / areas
are synced from it) or --reset-passwords is given.

    backend\.venv\Scripts\python backend\migrate.py              (migration 013 first)
    backend\.venv\Scripts\python tools\seed_org.py [--reset-passwords]

Refuses to run against the live project (app.settings.points_at_live).
"""
import argparse
import json
import os
import secrets
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))

from app import auth  # noqa: E402
from app.db import connect  # noqa: E402
from app.settings import Settings, points_at_live  # noqa: E402

ORG = os.path.join(ROOT, "data", "org", "zones.json")
SECRETS = os.path.join(ROOT, "data", "org", "demo_users.local.json")
# (user name, display name, title, role, corporation, zone, department (Field only, D72))
DEMO = [
    # D72: each corporation has its own Head office; there is no common commissioner (was "commissioner" until D72)
    ("coimbatore.commissioner", "Coimbatore Commissioner (demo)", "Commissioner", "head", "ccmc", None, None),
    ("north.zonal", "North Zone AC (demo)", "Zonal Assistant Commissioner", "zonal", "ccmc", "ccmc_north", None),
    ("north.field1", "North Bill Collector 1 (demo)", "Bill Collector", "field", "ccmc", "ccmc_north", "revenue"),
    # D72: the Electrical title is a placeholder: confirm with the corporation
    ("north.electrical1", "North Electrical 1 (demo)", "Junior Engineer (Electrical)", "field", "ccmc", "ccmc_north", "electrical"),
    ("south.zonal", "South Zone AC (demo)", "Zonal Assistant Commissioner", "zonal", "ccmc", "ccmc_south", None),
    # one Head office per other corporation, so every analysed area has someone who may open it
    ("trichy.commissioner", "Tiruchirappalli Commissioner (demo)", "Commissioner", "head", "tcmc", None, None),
    ("tiruppur.commissioner", "Tiruppur Commissioner (demo)", "Commissioner", "head", "tpcmc", None, None),
    ("madurai.commissioner", "Madurai Commissioner (demo)", "Commissioner", "head", "mcmc", None, None),
]


def zone_id(corp, name):
    return f"{corp}_{name.lower().replace(' ', '_')}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--reset-passwords", action="store_true")
    a = ap.parse_args()
    s = Settings()
    if points_at_live(s.database_url, s.supabase_url):
        sys.exit("refused: backend/.env points at the live project")
    with open(ORG, encoding="utf-8") as f:
        org = json.load(f)
    try:
        with open(SECRETS, encoding="utf-8") as f:
            known = json.load(f)
    except (OSError, ValueError):
        known = {}
    with connect() as c:
        for co in org["corporations"]:
            c.execute("""insert into corporations (id, name, city) values (%s, %s, %s)
                         on conflict (id) do update set name = excluded.name, city = excluded.city""",
                      (co["id"], co["name"], co["city"]))
            for i, z in enumerate(co["zones"]):
                c.execute("""insert into zones (id, corporation_id, name, ord) values (%s, %s, %s, %s)
                             on conflict (id) do update set name = excluded.name, ord = excluded.ord""",
                          (zone_id(co["id"], z), co["id"], z, i))
        for slug, z in org["areas"].items():
            c.execute("""insert into area_zones (area_slug, zone_id) values (%s, %s)
                         on conflict (area_slug) do update set zone_id = excluded.zone_id
                         where area_zones.zone_id is distinct from excluded.zone_id""", (slug, z))
        made = []
        for uname, name, title, role, corp, zone, dept in DEMO:
            row = c.execute("select id from users where username = %s", (uname,)).fetchone()
            if row and not a.reset_passwords and uname in known:
                continue
            pw = secrets.token_urlsafe(12)
            if row:
                c.execute("update users set password_hash = %s, active = true where id = %s", (auth.hash_password(pw), row[0]))
                c.execute("delete from sessions where user_id = %s", (row[0],))
            else:
                c.execute("""insert into users (username, name, title, role, corporation_id, zone_id, password_hash, department)
                             values (%s, %s, %s, %s, %s, %s, %s, %s)""",
                          (uname, name, title, role, corp, zone, auth.hash_password(pw), dept))
            known[uname] = {"password": pw, "role": auth.ROLE_LABEL[role], "corporation": corp, "zone": zone}
            made.append(uname)
        n = {t: c.execute(f"select count(*) from {t}").fetchone()[0] for t in ("corporations", "zones", "area_zones", "users")}
    os.makedirs(os.path.dirname(SECRETS), exist_ok=True)
    with open(SECRETS, "w", encoding="utf-8") as f:
        json.dump(known, f, indent=1)
    print("rows:", n)
    print("users created or reset:", made or "none", f"(passwords in {os.path.relpath(SECRETS, ROOT)}, git-ignored)")


if __name__ == "__main__":
    main()
