r"""migrate_test.py — apply backend/migrations/*.sql (backend/migrate.py), but only on the TEST project.

    backend\.venv\Scripts\python tools\migrate_test.py

Refuses unless backend/.env points at the test project vasrdiqjlhksciwavbjw and not at the live one (the same guard as
the other data tools).
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))

from app.settings import Settings, points_at_live  # noqa: E402

TEST_REF = "vasrdiqjlhksciwavbjw"


def main():
    s = Settings()
    if points_at_live(s.database_url, s.supabase_url) or TEST_REF not in (s.database_url or ""):
        sys.exit("refused: backend/.env does not point at the test project")
    import migrate
    migrate.main()


if __name__ == "__main__":
    main()
