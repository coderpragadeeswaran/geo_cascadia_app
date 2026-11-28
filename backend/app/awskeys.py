"""D95: is the copilot's AWS key set (aws_builder.env, the Builder role's temporary keys) still working?

The copilot falls back to its built-in answers when Nova can't be called (copilot.py); without this, nobody noticed that
the keys had expired. This module keeps one status:

    ok        the keys answer AWS's identity check (STS GetCallerIdentity: free, needs no permission, no Nova call)
    expiring  they answer, and the expiry time written in the file is less than 30 minutes away
    expired   AWS refuses them (expired / invalid token), or the file is missing / has no keys / the AI is switched off
    unknown   AWS could not be reached (no network): says nothing about the keys; the last real status is kept beside it

When it is checked: once at start (start_phase2.ps1 prints `startup_line()`; the API's own first check runs at once),
then every CHECK_EVERY_S (10 min); within a minute when aws_builder.env changes (fresh keys are picked up without a
restart: copilot_model.Nova already re-reads the file); at once when a Nova call fails with an expired / invalid
credentials error (`suspect()`); and on "Recheck now" (POST /ai/status/recheck). One log line only when the status
changes. The keys are never printed, logged or sent anywhere but AWS.

Expiry time: the Builder role's file usually has none (then "expiry not known"). A line AWS_CREDENTIAL_EXPIRATION=<ISO
time> (the name `aws configure export-credentials` writes), or AWS_SESSION_EXPIRATION / AWS_EXPIRATION, is used when
present.
"""
import logging
import os
import threading
import time
from datetime import datetime, timedelta, timezone

from .copilot_model import EXPIRED, REGION, keys_path, read_keys

log = logging.getLogger("geo_cascadia")

CHECK_EVERY_S = 600                    # the regular identity check
FILE_POLL_S = 60                       # how often the file's time is looked at (no AWS call unless it changed)
SOON = timedelta(minutes=30)           # "expiring soon"
EXPIRY_KEYS = ("AWS_CREDENTIAL_EXPIRATION", "AWS_SESSION_EXPIRATION", "AWS_EXPIRATION")
IST = timezone(timedelta(hours=5, minutes=30))


def _expiry(k):
    for name in EXPIRY_KEYS:
        v = k.get(name)
        if v:
            try:
                t = datetime.fromisoformat(v.replace("Z", "+00:00"))
                return t if t.tzinfo else t.replace(tzinfo=timezone.utc)
            except ValueError:
                return None
    return None


def hhmm(t):
    return t.astimezone(IST).strftime("%H:%M") if t else None


def identity_check():
    """one check of the key file against AWS: {state, reason, expires_at (datetime | None)}"""
    if os.environ.get("COPILOT_MODEL_OFF") == "1":
        return {"state": "expired", "reason": "The AI is switched off on this server (COPILOT_MODEL_OFF=1).", "expires_at": None}
    path = keys_path()
    try:
        k = read_keys(path)
    except OSError:
        return {"state": "expired", "reason": "No AWS key file (aws_builder.env) on this computer.", "expires_at": None}
    if not (k.get("AWS_ACCESS_KEY_ID") and k.get("AWS_SECRET_ACCESS_KEY")):
        return {"state": "expired", "reason": "aws_builder.env has no AWS keys.", "expires_at": None}
    exp = _expiry(k)
    import boto3
    from botocore.config import Config
    from botocore.exceptions import BotoCoreError, ClientError
    try:
        sts = boto3.Session(aws_access_key_id=k["AWS_ACCESS_KEY_ID"], aws_secret_access_key=k["AWS_SECRET_ACCESS_KEY"],
                            aws_session_token=k.get("AWS_SESSION_TOKEN") or None, region_name=REGION).client(
            "sts", endpoint_url=f"https://sts.{REGION}.amazonaws.com",
            config=Config(connect_timeout=4, read_timeout=6, retries={"max_attempts": 1}))
        sts.get_caller_identity()
    except ClientError as e:
        code = (e.response or {}).get("Error", {}).get("Code", "ClientError")
        if any(x in code for x in EXPIRED):
            return {"state": "expired", "reason": f"AWS refused the keys ({code}).", "expires_at": exp}
        return {"state": "unknown", "reason": f"AWS answered {code}; the keys could not be checked.", "expires_at": exp}
    except BotoCoreError as e:
        return {"state": "unknown", "reason": f"AWS could not be reached ({type(e).__name__}).", "expires_at": exp}
    now = datetime.now(timezone.utc)
    if exp and exp <= now:
        return {"state": "expired", "reason": f"The keys expired at {hhmm(exp)}.", "expires_at": exp}
    if exp and exp - now < SOON:
        return {"state": "expiring", "reason": f"The keys expire at {hhmm(exp)} (in {int((exp - now).total_seconds() // 60)} min).",
                "expires_at": exp}
    return {"state": "ok", "reason": "The AWS keys work." + (f" They expire at {hhmm(exp)}." if exp else " Expiry time not known."),
            "expires_at": exp}


def startup_line():
    """start_phase2.ps1's one line"""
    r = identity_check()
    if r["state"] in ("ok", "expiring"):
        return "AWS keys OK" + (f" (expire at {hhmm(r['expires_at'])} IST)" if r["expires_at"] else " (expiry time not in the file)")
    if r["state"] == "expired":
        return ("AWS keys EXPIRED / invalid: copilot will use built-in answers. Put fresh keys in aws_builder.env and restart."
                f" [{r['reason']}]")
    return f"AWS keys not checked: {r['reason']} The copilot uses Nova if it can, else built-in answers."


class Monitor:
    """the one status, rechecked in a background thread"""

    def __init__(self):
        self._lock = threading.Lock()
        self._wake = threading.Event()
        self._started = False
        self._stamp = None
        self.status = {"state": "unknown", "reason": "Not checked yet.", "expires_at": None, "checked_at": None,
                       "since": None, "expired_at": None, "last_known": None}

    def public(self):
        s = dict(self.status)
        for k in ("expires_at", "checked_at", "since", "expired_at"):
            s[k] = s[k].isoformat() if s[k] else None
        s["fallback"] = s["state"] == "expired"           # the copilot answers with its built-in rules
        s["check_every_min"] = CHECK_EVERY_S // 60
        return s

    def check(self, why="scheduled"):
        r = identity_check()
        now = datetime.now(timezone.utc)
        try:
            self._stamp = os.path.getmtime(keys_path())
        except OSError:
            self._stamp = None
        with self._lock:
            old = self.status["state"]
            changed = r["state"] != old
            st = {**self.status, **r, "checked_at": now}
            if changed:
                st["since"] = now
                st["expired_at"] = (r["expires_at"] if r["expires_at"] and r["expires_at"] <= now else now) \
                    if r["state"] == "expired" else None
            if r["state"] != "unknown":
                st["last_known"] = r["state"]
            self.status = st
        if changed:
            (log.warning if r["state"] in ("expired", "expiring") else log.info)(
                "AWS keys: %s -> %s (%s; %s check)", old, r["state"], r["reason"].rstrip("."), why)
        if r["state"] == "ok" and old != "ok":
            from .copilot_model import NOVA                 # fresh keys: no "down for 5 minutes" left from the old ones
            NOVA.down_until = 0.0
        return self.public()

    def suspect(self):
        """a Nova call just failed with an expired / invalid credentials error: check now (in the background)"""
        self._wake.set()

    def start(self):
        if self._started:
            return
        self._started = True
        threading.Thread(target=self._run, name="aws-keys", daemon=True).start()

    def _run(self):
        last = 0.0
        while True:
            why = "start" if not last else "scheduled"
            try:
                stamp = os.path.getmtime(keys_path())
            except OSError:
                stamp = None
            if self._wake.is_set():
                why = "after a failed Nova call"
            elif last and stamp != self._stamp:
                why = "key file changed"
            elif last and time.monotonic() - last < CHECK_EVERY_S:
                self._wake.wait(FILE_POLL_S)
                continue
            self._wake.clear()
            try:
                self.check(why)
            except Exception as e:                           # noqa: BLE001 - a check never stops the monitor
                log.warning("AWS keys check failed (%s)", type(e).__name__)
            last = time.monotonic()


MONITOR = Monitor()


# ------------------------------------------------------------------------------------------------ the routes
from fastapi import APIRouter, Request  # noqa: E402

router = APIRouter(tags=["copilot"])


@router.get("/ai/status")
def ai_status(request: Request):
    """Head office / Platform admin: is the copilot's AI (Amazon Nova) working, or is it on built-in answers?"""
    from . import audit
    audit.skip(request)
    return {"offline": False, **MONITOR.public()}


@router.post("/ai/status/recheck")
def ai_recheck(request: Request):
    """"Recheck now": the identity check at once (fresh keys in aws_builder.env turn it green without a restart)"""
    from . import audit
    audit.skip(request)                                       # a status read, not an action on the city's data
    return {"offline": False, **MONITOR.check("recheck now")}
