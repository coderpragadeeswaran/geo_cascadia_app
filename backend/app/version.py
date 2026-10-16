"""D75: the version stamp. Which code is running: the app version (web/package.json, the one place it is set), the git
short hash, the branch and when it was built, plus (per area) the date of the data shown.

Where the commit comes from, in order:
  1. git, when the code runs from a working copy (the laptop): `git rev-parse` / `git branch --show-current`;
     "built" = the time the API started (a working copy has no build step), and `dirty` says so when files changed;
  2. BUNDLE_INFO.json at the repo root, written by tools/deploy/make_bundle.py into the deploy bundle (the server has no
     .git): its commit, branch and build time.
Neither readable -> `VersionError` when the API starts: it refuses to start rather than show "unknown". The web build
does the same (web/vite.config.ts): `npm run build` fails without a readable commit.
"""
import json
import os
import subprocess
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


class VersionError(RuntimeError):
    pass


def app_version():
    with open(os.path.join(ROOT, "web", "package.json"), encoding="utf-8") as f:
        v = json.load(f).get("version")
    if not v:
        raise VersionError("web/package.json has no version")
    return v


def _git(*a):
    return subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True, timeout=10, check=True).stdout.strip()


def read(started=None):
    """{version, hash, branch, built_at, source, dirty} — raises VersionError when the commit can't be read"""
    started = started or datetime.now(timezone.utc)
    if os.path.isdir(os.path.join(ROOT, ".git")):
        try:
            h, br = _git("rev-parse", "--short=7", "HEAD"), _git("branch", "--show-current")
            dirty = bool(_git("status", "--porcelain", "--untracked-files=no"))
        except (OSError, subprocess.SubprocessError) as e:
            raise VersionError(f"the git commit can't be read ({type(e).__name__})") from None
        if not h:
            raise VersionError("the git commit can't be read (empty)")
        return {"version": app_version(), "hash": h, "branch": br or "(detached)", "dirty": dirty,
                "built_at": started.isoformat(timespec="seconds"), "source": "working copy"}
    p = os.path.join(ROOT, "BUNDLE_INFO.json")
    try:
        with open(p, encoding="utf-8") as f:
            b = json.load(f)
        h = (b.get("commit") or "")[:7]
    except (OSError, ValueError):
        h, b = "", {}
    if not h:
        raise VersionError("neither git nor BUNDLE_INFO.json gives the commit: refusing to start without a version")
    built = b.get("built_at") or (datetime.fromtimestamp(b["commit_time"], timezone.utc).isoformat(timespec="seconds")
                                  if b.get("commit_time") else None)
    if not b.get("branch") or not built:
        raise VersionError("BUNDLE_INFO.json lacks the branch or the build time: rebuild the bundle")
    return {"version": app_version(), "hash": h, "branch": b["branch"], "dirty": bool(b.get("dirty")),
            "built_at": built, "source": "deploy bundle"}
