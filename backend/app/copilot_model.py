"""D90: the copilot's model — Amazon Nova on Bedrock (Converse with tool use), with the Builder-role keys.

- **Keys:** the Builder role's file (`AWS_BUILDER_ENV`, default `<repo>/../aws_builder.env`: the Phase 2 copy beside the
  repo), KEY=value lines, quotes / spaces / `export ` removed — the same rule as tools/deploy_DISABLED/aws_ops.read_keys
  (D37). Read again whenever the file changes, so fresh keys pasted from the access portal work without a restart.
  Never printed, logged or sent anywhere but Bedrock.
- **Model:** the first of COPILOT_MODELS the keys may call (default: Nova Pro, Nova 2 Lite, Nova Lite, Nova Micro — the
  APAC inference profiles, so the data stays in the Asia Pacific regions). Picked on the first question with a 1-token
  probe, kept until the keys change. temperature 0.
- **Unavailable** (no file, expired keys, no model allowed, Bedrock not answering): `Unavailable` with a plain reason;
  the copilot then answers with its built-in rules (copilot_rules.py).
- **Cost:** tokens x the model's price (US$ per million tokens). Nova Lite's price is the pipeline's own (Config
  vlm_in_per_m / vlm_out_per_m); the others are AWS's published on-demand prices, overridable with COPILOT_PRICES.
"""
import json
import logging
import os
import threading
import time

from .settings import ROOT

log = logging.getLogger("geo_cascadia")

DEFAULT_MODELS = ("apac.amazon.nova-pro-v1:0", "apac.amazon.nova-2-lite-v1:0", "apac.amazon.nova-lite-v1:0",
                  "apac.amazon.nova-micro-v1:0")
# US$ per million tokens (input, output)
PRICES = {"nova-pro": (0.80, 3.20), "nova-2-lite": (0.30, 2.50), "nova-lite": (0.06, 0.24), "nova-micro": (0.035, 0.14)}
NAMES = {"nova-pro": "Amazon Nova Pro", "nova-2-lite": "Amazon Nova 2 Lite", "nova-lite": "Amazon Nova Lite",
         "nova-micro": "Amazon Nova Micro"}
EXPIRED = ("ExpiredToken", "RequestExpired", "InvalidClientTokenId", "UnrecognizedClientException", "InvalidSignature",
           "SignatureDoesNotMatch")
NOT_ALLOWED = ("AccessDenied", "ValidationException", "ResourceNotFound", "ModelNotReady", "ModelError")
REGION = "ap-south-1"


class Unavailable(Exception):
    """the model can't be used now; str(e) is a plain sentence for the panel"""


def family(model_id):
    m = (model_id or "").lower()
    for k in ("nova-2-lite", "nova-pro", "nova-lite", "nova-micro"):
        if k in m:
            return k
    return None


def price(model_id):
    over = os.environ.get("COPILOT_PRICES")             # e.g. '{"nova-lite": [0.06, 0.24]}'
    fam = family(model_id)
    if over:
        try:
            v = json.loads(over).get(fam)
            if v:
                return float(v[0]), float(v[1])
        except (ValueError, TypeError, AttributeError):
            pass
    if fam == "nova-lite":
        try:                                            # the pipeline's own Nova Lite price (Config)
            import geo_cascadia.config as gc
            cfg = gc.Config()
            return float(cfg.vlm_in_per_m), float(cfg.vlm_out_per_m)
        except Exception:                               # noqa: BLE001
            pass
    return PRICES.get(fam, (0.0, 0.0))


def usd(model_id, tok_in, tok_out):
    pi, po = price(model_id)
    return round(tok_in / 1e6 * pi + tok_out / 1e6 * po, 8)


def model_name(model_id):
    return NAMES.get(family(model_id), model_id or "rules")


def keys_path():
    return os.environ.get("AWS_BUILDER_ENV") or os.path.join(os.path.dirname(ROOT), "aws_builder.env")


def read_keys(path):
    k = {}
    with open(path, encoding="utf-8-sig") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            name, _, val = line.partition("=")
            k[name.strip().removeprefix("export ").strip()] = "".join(val.split()).strip("'\"")
    return k


def _suspect():
    """D95: tell the key monitor (awskeys.py) that AWS just refused the keys"""
    try:
        from .awskeys import MONITOR
        MONITOR.suspect()
    except Exception:                                   # noqa: BLE001
        pass


def _code(e):
    return (getattr(e, "response", None) or {}).get("Error", {}).get("Code", type(e).__name__)


class Nova:
    """one Bedrock runtime client per key file version; the chosen model; a short memory of the last failure"""

    def __init__(self):
        self._lock = threading.Lock()
        self._stamp = None
        self._client = None
        self.model = None
        self.down_until = 0.0
        self.reason = None

    def _models(self):
        env = os.environ.get("COPILOT_MODELS")
        return tuple(m.strip() for m in env.split(",") if m.strip()) if env else DEFAULT_MODELS

    def client(self):
        if os.environ.get("COPILOT_MODEL_OFF") == "1":            # the built-in answers only (no AWS call at all)
            raise Unavailable("The AI helper is switched off on this server (COPILOT_MODEL_OFF=1).")
        path = keys_path()
        try:
            stamp = os.path.getmtime(path)
        except OSError:
            raise Unavailable("The AI helper has no AWS keys on this computer.") from None
        with self._lock:
            if stamp != self._stamp:                     # new keys pasted: a new client, pick the model again
                try:
                    k = read_keys(path)
                except OSError:
                    raise Unavailable("The AI helper's key file can't be read.") from None
                if not (k.get("AWS_ACCESS_KEY_ID") and k.get("AWS_SECRET_ACCESS_KEY")):
                    raise Unavailable("The AI helper's key file has no keys.")
                import boto3
                from botocore.config import Config
                s = boto3.Session(aws_access_key_id=k["AWS_ACCESS_KEY_ID"], aws_secret_access_key=k["AWS_SECRET_ACCESS_KEY"],
                                  aws_session_token=k.get("AWS_SESSION_TOKEN") or None, region_name=REGION)
                self._client = s.client("bedrock-runtime", config=Config(connect_timeout=4, read_timeout=25,
                                                                          retries={"max_attempts": 2, "mode": "standard"}))
                self._stamp, self.model, self.down_until, self.reason = stamp, None, 0.0, None
            if time.monotonic() < self.down_until:
                raise Unavailable(self.reason or "The AI helper is not available right now.")
            return self._client

    def _fail(self, why, for_s=120):
        with self._lock:
            self.down_until, self.reason = time.monotonic() + for_s, why
        raise Unavailable(why)

    def pick(self):
        """the best model the keys may call (probed once per key file)"""
        br = self.client()
        if self.model:
            return br, self.model
        from botocore.exceptions import BotoCoreError, ClientError
        tried = []
        for m in self._models():
            try:
                br.converse(modelId=m, messages=[{"role": "user", "content": [{"text": "ok"}]}],
                            inferenceConfig={"maxTokens": 1, "temperature": 0})
                self.model = m
                log.info("copilot: model %s", m)
                return br, m
            except ClientError as e:
                c = _code(e)
                if any(x in c for x in EXPIRED):
                    _suspect()                                # D95: the key status is checked at once
                    self._fail("The AI helper's AWS keys have expired. Paste fresh Builder keys into aws_builder.env.", 300)
                if "Throttl" in c:
                    self._fail("The AI helper is busy. Try again in a minute.", 20)
                tried.append(f"{m}: {c}")
            except BotoCoreError as e:
                self._fail(f"The AI helper can't reach Amazon Bedrock ({type(e).__name__}).", 60)
        log.warning("copilot: no Nova model allowed (%s)", "; ".join(tried))
        self._fail("The AI helper's AWS role may not use any Amazon Nova model.", 600)

    def converse(self, system, messages, tools, max_tokens=700):
        """one Converse call: (response, model, tokens_in, tokens_out)"""
        br, m = self.pick()
        from botocore.exceptions import BotoCoreError, ClientError
        try:
            r = br.converse(modelId=m, system=[{"text": system}], messages=messages,
                            toolConfig={"tools": tools, "toolChoice": {"auto": {}}} if tools else None,
                            inferenceConfig={"maxTokens": max_tokens, "temperature": 0}) if tools else \
                br.converse(modelId=m, system=[{"text": system}], messages=messages,
                            inferenceConfig={"maxTokens": max_tokens, "temperature": 0})
        except ClientError as e:
            c = _code(e)
            if any(x in c for x in EXPIRED):
                _suspect()                                    # D95: the key status is checked at once
                self._fail("The AI helper's AWS keys have expired. Paste fresh Builder keys into aws_builder.env.", 300)
            if "Throttl" in c or "ServiceUnavailable" in c:
                self._fail("The AI helper is busy. Try again in a minute.", 15)
            if any(x in c for x in NOT_ALLOWED):
                with self._lock:
                    self.model = None                     # pick again next time
            raise Unavailable(f"The AI helper could not answer ({c}).") from None
        except BotoCoreError as e:
            self._fail(f"The AI helper didn't answer in time ({type(e).__name__}).", 30)
        u = r.get("usage") or {}
        return r, m, int(u.get("inputTokens", 0)), int(u.get("outputTokens", 0))


NOVA = Nova()
