"""D90: the copilot's fixed tool set. The model only picks a tool and its arguments; it never writes SQL and never calls
an endpoint itself.

**Same permissions as the buttons.** Every tool calls the app's OWN API routes (`Inner`: a request to this server,
127.0.0.1, with the signed-in user's session cookie), so `auth.guard` / `auth.POLICY`, the handlers' zone and corporation
checks, the demo read-only rule and the audit log all apply exactly as when the person clicks. A refusal comes back as
the route's own plain sentence ("Head office sends a work order to a zone; …").

**Read tools** answer at once. **Action tools** never act: they check what would happen (a preview or a read) and return
a *pending* action that the person must Confirm; `execute` then runs it through the same routes, with a signed
`X-GC-Copilot` header so the audit row says "via copilot, confirmed by <user>"; reversible ones keep an undo.
Caps: 50 items per action; no deletes; no paid analysis is started (approving a request starts nothing, D74).

Text that comes from the data (shop signs, OCR, owner notes, addresses, street names) is handed to the model only as
quoted data (`q()`), never as instructions.
"""
import hashlib
import hmac
import logging
import re
import unicodedata
from datetime import date, timedelta

import httpx

from . import auth

log = logging.getLogger("geo_cascadia")

MAX_ITEMS = 50                       # the most one action may touch
KEEP_RESULT = 200                    # the most a result set ("them") remembers
SHOW_ITEMS = 10                      # D92: an answer's list opens with its first 10, then "Show all N"
HEADER = "X-GC-Copilot"


class ToolError(Exception):
    """a plain sentence for the person (a refusal, nothing found, a bad argument); `next`: up to 2 questions to offer as
    buttons ("Only Head office can approve. Want to see which are waiting?" -> ["Show the analysis requests"])"""

    def __init__(self, msg, next=None):
        super().__init__(msg)
        self.next = list(next or [])[:2]


# ------------------------------------------------------------------------------------------------ language
def T(lang, en, ta):
    return ta if lang == "ta" and ta else en


def q(s, n=120):
    """data text for the model: one line, no control characters, at most n characters, in «» quotes"""
    s = "".join(ch for ch in str(s or "") if unicodedata.category(ch)[0] != "C" or ch == " ")
    s = " ".join(s.split())[:n].replace("«", "\"").replace("»", "\"")
    return f"«{s}»" if s else None


def plural(n, one, many, lang="en", ta=None):
    return f"{n} {T(lang, one if n == 1 else many, ta)}"


# ------------------------------------------------------------------------------------------------ the inner client
def sign(request, kind, uid, action_id=""):
    key = request.app.state.audit.address.key()
    return hmac.new(key, f"copilot|{kind}|{uid}|{action_id}".encode(), hashlib.sha256).hexdigest()[:32]


def header_value(request, p, kind="read", action_id=""):
    return f"{kind}.{p.id}.{action_id}.{sign(request, kind, p.id, action_id)}"


def verify_header(app, value, uid):
    """audit.build_event: {"via": "copilot", "confirmed": bool, "action": id} when the header is genuine, else None"""
    try:
        kind, u, action_id, sig = value.split(".", 3)
        if int(u) != uid or kind not in ("read", "act"):
            return None
        key = app.state.audit.address.key()
        want = hmac.new(key, f"copilot|{kind}|{uid}|{action_id}".encode(), hashlib.sha256).hexdigest()[:32]
        if not hmac.compare_digest(sig, want):
            return None
        return {"via": "copilot", "confirmed": kind == "act", "action": action_id or None}
    except (ValueError, AttributeError):
        return None


def detail_text(body, status):
    d = (body or {}).get("detail") if isinstance(body, dict) else None
    if isinstance(d, str) and d:
        d = re.sub(r"^Not allowed:\s*", "", d)
        return d[:1].upper() + d[1:]
    if isinstance(d, list):
        return "Some of the entries aren’t valid."
    if status == 403:
        return "Your role can’t do this."
    if status == 404:
        return "That was not found."
    if status == 429:
        return "Too many requests: try again in a minute."
    return "Something went wrong on the server. Try again in a moment." if status >= 500 else "That didn’t work."


class Inner:
    """this server's own routes, as the signed-in user"""

    def __init__(self, request, p, kind="read", action_id=""):
        srv = request.scope.get("server") or ("127.0.0.1", 8000)
        host = "127.0.0.1" if srv[0] in (None, "0.0.0.0", "::", "testserver") else srv[0]
        host = f"[{host}]" if ":" in host else host
        self.base = f"http://{host}:{srv[1] or 8000}"
        tok = request.cookies.get(auth.COOKIE)
        self.cookies = {auth.COOKIE: tok} if tok else {}
        self.headers = {HEADER: header_value(request, p, kind, action_id)}
        test = request.headers.get("x-gc-test-run")
        if test:
            self.headers["X-GC-Test-Run"] = test             # D70: a test run stays marked as test
        self.http = httpx.Client(base_url=self.base, cookies=self.cookies, headers=self.headers, timeout=25.0)

    def close(self):
        self.http.close()

    def call(self, method, path, params=None, body=None, timeout=None):
        try:
            r = self.http.request(method, path, params={k: v for k, v in (params or {}).items() if v not in (None, "", False)},
                                  json=body, timeout=timeout or 25.0)
        except httpx.TimeoutException:
            raise ToolError("The server took too long to answer. Try again.") from None
        except httpx.HTTPError:
            raise ToolError("The server isn’t answering. Try again in a moment.") from None
        try:
            data = r.json()
        except ValueError:
            data = {}
        if r.status_code >= 400:
            raise ToolError(detail_text(data, r.status_code))
        return data

    def get(self, path, **params):
        return self.call("GET", path, params=params)

    def post(self, path, body=None, timeout=None):
        return self.call("POST", path, body=body or {}, timeout=timeout)

    def patch(self, path, body):
        return self.call("PATCH", path, body=body)


# ------------------------------------------------------------------------------------------------ helpers
GENERIC = {"road", "rd", "street", "st", "main", "the", "salai", "cross", "approx", "nagar"}


def _tokens(s):
    return [t for t in re.findall(r"[a-z0-9]+", (s or "").lower())]


def street_match(want, have):
    """'Sathy Road' ~ 'Sathy Main Road'; '8th street' ~ '8th Street, Ganapathy'"""
    w = [t for t in _tokens(want) if t not in GENERIC] or _tokens(want)
    h = _tokens(have)
    return bool(w) and all(any(x.startswith(t) for x in h) for t in w)


def plain_reason(r):
    r = r or ""
    m = re.match(r"record (\d+) floor\(s\), imagery shows (\d+)", r)
    if m:
        return f"Register: {m[1]} floor{'s' if m[1] != '1' else ''} · photo shows {m[2]}"
    m = re.match(r"record says (\w+), imagery shows (\w+)", r)
    if m:
        return f"Register: {m[1]} · photo shows {m[2]}"
    m = re.match(r"record pin (\d+) m from the building", r)
    if m:
        return f"The register’s pin is {m[1]} m away"
    m = re.match(r"record (\d+) m2 vs footprint (\d+) m2", r)
    if m:
        return f"Register area {m[1]} m² · outline {m[2]} m²"
    if r == "building has no record":
        return "Not in the property register"
    return r[:1].upper() + r[1:] if r else None


def plain_reason_ta(r):
    r = r or ""
    m = re.match(r"record (\d+) floor\(s\), imagery shows (\d+)", r)
    if m:
        return f"பதிவேடு: {m[1]} மாடி · புகைப்படம்: {m[2]}"
    m = re.match(r"record says (\w+), imagery shows (\w+)", r)
    if m:
        return f"பதிவேடு: {USE_TA.get(m[1], m[1])} · புகைப்படம்: {USE_TA.get(m[2], m[2])}"
    m = re.match(r"record pin (\d+) m from the building", r)
    if m:
        return f"பதிவேட்டுக் குறி {m[1]} மீ தொலைவில்"
    m = re.match(r"record (\d+) m2 vs footprint (\d+) m2", r)
    if m:
        return f"பதிவேட்டுப் பரப்பு {m[1]} ச.மீ · வரைபடம் {m[2]} ச.மீ"
    if r == "building has no record":
        return "சொத்துப் பதிவேட்டில் இல்லை"
    return plain_reason(r)


USE_TA = {"residential": "வீடு", "commercial": "கடை", "mixed": "கடை + வீடு", "institutional": "நிறுவனம்",
          "industrial": "தொழிற்சாலை", "other": "மற்றவை"}
USE_WORDS = {"shop": ["commercial", "mixed"], "shops": ["commercial", "mixed"], "commercial": ["commercial", "mixed"],
             "house": ["residential"], "houses": ["residential"], "residential": ["residential"], "homes": ["residential"],
             "mixed": ["mixed"], "institutional": ["institutional"], "industrial": ["industrial"]}
REGISTER = {"not_in_register": "no_record", "differs": "discrepancy", "matches": "matched"}
DUE_TA = {"on_track": "நேரத்தில்", "due_soon": "விரைவில்", "overdue": "தாமதம்"}


def conf_of(b):
    """a plain confidence word for a building: needs a check / clear photo / partial view"""
    if (b.get("review") or {}).get("status") == "pending" or (b.get("review") or {}).get("queued"):
        return "check"
    fl = ((b.get("attributes") or {}).get("floors") or {}).get("status")
    return "high" if fl == "measured" else "medium"


def photo_of(rec, kind):
    ev = rec.get("evidence") or {}
    v = ev.get("attribute_view") if kind == "building" else None
    v = v or (ev.get("views") or [None])[0]
    if not v or not v.get("pano_id"):
        return None
    out = {k: v.get(k) for k in ("pano_id", "heading", "pitch", "fov", "x1", "y1", "x2", "y2") if v.get(k) is not None}
    out.setdefault("fov", 90)
    return out


def resolve_zone(inner, name):
    """a zone name ('North', 'north zone') -> its id, among the zones this user may send to (GET /workorders/meta)"""
    if not name:
        return None, None
    meta = inner.get("/workorders/meta")
    want = re.sub(r"(?i)\bzone\b|\boffice\b", "", name).strip().lower()
    for z in meta.get("zones") or []:
        if z["name"].lower() == want or z["name"].lower().startswith(want) or z["id"].lower() == name.lower():
            return z["id"], z["name"]
    names = ", ".join(z["name"] for z in meta.get("zones") or [])
    raise ToolError(f"There is no zone called {name!r} you can send to" + (f" (yours: {names})." if names else "."))


def today_ist():
    from .deadlines import today
    return today()


# ------------------------------------------------------------------------------------------------ context
class Ctx:
    """what the copilot knows about the person and the screen"""

    def __init__(self, request, p, context, state, lang):
        self.request, self.p, self.lang = request, p, lang
        c = context or {}
        self.page = str(c.get("page") or "explore")[:20]
        self.area = c.get("area") if isinstance(c.get("area"), str) else None
        sel = c.get("selected") if isinstance(c.get("selected"), dict) else None
        self.selected = ({"kind": str(sel.get("kind"))[:20], "area": str(sel.get("area") or self.area or "")[:80],
                          "id": str(sel.get("id"))[:80]} if sel and sel.get("id") is not None else None)
        wo = c.get("work_order")
        self.work_order = int(wo) if isinstance(wo, (int, str)) and str(wo).isdigit() else None
        fr = c.get("field_route")
        self.field_route = [int(x) for x in fr if str(x).isdigit()][:50] if isinstance(fr, list) else []
        self.state = state                                   # the chat's state: last result, pending, undo
        self.question = ""
        self.inner = Inner(request, p)

    def close(self):
        self.inner.close()


def out(card=None, facts=None, result=None, pending=None, client=None, text=None):
    return {"card": card, "facts": facts or {}, "result": result, "pending": pending, "client": client, "text": text}


# ------------------------------------------------------------------------------------------------ READ: places
def _areas(ctx, area):
    cards = ctx.inner.get("/areas").get("areas") or []
    if not cards:
        raise ToolError(T(ctx.lang, "No analysed areas in your scope yet.", "உங்கள் பகுதியில் இன்னும் ஆய்வு செய்த பகுதி இல்லை."))
    if area in (None, "", "current") and ctx.area and ctx.page == "explore":
        hit = [a for a in cards if a["slug"] == ctx.area]
        return hit or cards
    if area and area not in ("all", "current"):
        hit = [a for a in cards if a["slug"] == area or street_match(area, a["name"])]
        if not hit:
            raise ToolError(f"No analysed area called {area!r} in your scope.")
        return hit
    return cards


ZONE_NAMES = ("north", "south", "east", "west", "central")


def clean_zone(zone):
    """D91: only a real zone name counts as a zone ("North", "north zone"); "Ward 29" or a street is never a zone.
    Returns (zone or None, ward number or None)"""
    if not zone:
        return None, None
    z = str(zone).strip()
    m = re.search(r"(?i)\bward\s*(\d{1,3})\b", z)
    if m:
        return None, int(m.group(1))
    w = re.sub(r"(?i)\bzone\b|\boffice\b", "", z).strip().lower()
    return (z if w.split(" ")[0] in ZONE_NAMES else None), None


def ward_area(ctx, ward):
    """D91: "Ward 29" when an analysed area IS that ward's survey ("Ward 29, Coimbatore") means that area — the number
    on its map cards (373 buildings checked), not a ward-boundary cut of every area"""
    if ward is None:
        return None
    for a in ctx.inner.get("/areas").get("areas") or []:
        if re.match(rf"(?i)^ward\s*{int(ward)}\b", a.get("name") or ""):
            return a["slug"]
    return None


def find_places(ctx, kind="buildings", register="any", use=None, min_floors=None, max_floors=None,
                floors_measured=None, street=None, ward=None, zone=None, area=None, confidence=None, **_):
    """buildings / poles / streetlights / dark stretches with filters, over the areas the user may see"""
    lang = ctx.lang
    zone, zward = clean_zone(zone)
    if zward is not None and ward is None:
        ward = zward
    if street and re.match(r"(?i)^ward\s*\d+$", str(street).strip()):
        ward, street = ward if ward is not None else int(re.findall(r"\d+", street)[0]), None
    if ward is not None and area in (None, "", "current", "all"):
        wa = ward_area(ctx, ward)
        if wa:
            area, ward = wa, None
    kind = (kind or "buildings").lower()
    kind = {"building": "buildings", "shops": "buildings", "pole": "poles", "streetlight": "streetlights",
            "lights": "streetlights", "dark_stretch": "dark_stretches", "gaps": "dark_stretches"}.get(kind, kind)
    if kind not in ("buildings", "poles", "streetlights", "dark_stretches"):
        raise ToolError("Choose buildings, poles, streetlights or dark stretches.")
    uses = USE_WORDS.get(str(use).lower()) if use else None
    if use and not uses:
        uses = [str(use).lower()]
    reg = REGISTER.get(register) if register and register != "any" else None
    areas = _areas(ctx, area)
    zone_wards = None
    if zone:
        wards = ctx.inner.get("/org/wards").get("wards") or []
        want = re.sub(r"(?i)\bzone\b", "", str(zone)).strip().lower()
        zone_wards = {w["id"] for w in wards if (w.get("zone_name") or "").lower().startswith(want)}
        if not zone_wards:
            raise ToolError(f"No zone called {zone!r} in your scope.")
    items, total_scanned = [], 0
    for a in areas:
        slug = a["slug"]
        objects = None
        if ward is not None or zone_wards is not None:
            objects = ctx.inner.get(f"/areas/{slug}/wards").get("objects") or {}
        recs = []
        if kind == "buildings":
            pg = 1
            while True:
                r = ctx.inner.get(f"/areas/{slug}/buildings", status=reg, page=pg, page_size=500)
                recs += r.get("rows") or []
                if pg * 500 >= (r.get("total") or 0):
                    break
                pg += 1
        elif kind in ("poles", "streetlights"):
            st = {"no_record": "unrecorded_asset", "discrepancy": "discrepancy", "matched": "matched"}.get(reg) if reg else None
            r = ctx.inner.get(f"/areas/{slug}/assets", type=kind[:-1], status=st, page_size=500)
            recs = r.get("rows") or []
        else:
            g = ctx.inner.get(f"/areas/{slug}/geojson", layers="gaps")
            recs = [{**f["properties"], "_geom": f.get("geometry")} for f in g.get("features") or []]
        total_scanned += len(recs)
        okind = {"buildings": "building", "poles": "asset", "streetlights": "asset", "dark_stretches": "dark_stretch"}[kind]
        for b in recs:
            if street and not street_match(street, b.get("street")):
                continue
            if kind == "buildings":
                at = b.get("attributes") or {}
                u = (at.get("use") or {}).get("value")
                if uses and u not in uses:
                    continue
                fl = at.get("floors") or {}
                fv = fl.get("value")
                if min_floors is not None and not (isinstance(fv, (int, float)) and fv >= int(min_floors)):
                    continue
                if max_floors is not None and not (isinstance(fv, (int, float)) and fv <= int(max_floors)):
                    continue
                if floors_measured is True and fl.get("status") != "measured":
                    continue
                if floors_measured is False and fl.get("status") == "measured":
                    continue
                c = conf_of(b)
            else:
                c = b.get("confidence") or ("high" if kind == "dark_stretches" else "medium")
            if confidence and c != confidence and not (confidence == "low" and c == "check"):
                continue
            key = f"{'building' if okind == 'building' else 'asset' if okind == 'asset' else 'dark_stretch'}:{b.get('id')}"
            if objects is not None:
                o = objects.get(key) or {}
                if ward is not None and str(o.get("number")) != str(ward):
                    continue
                if zone_wards is not None and o.get("ward") not in zone_wards:
                    continue
            items.append(_place_item(b, okind, slug, kind, lang))
    if kind == "dark_stretches":
        items.sort(key=lambda x: -(x.get("length_m") or 0))
    else:
        items.sort(key=lambda x: ({"high": 0, "medium": 1, "check": 2, "low": 2}.get(x["conf"], 1), x["street"] or ""))
    if street and items and len({i["street"] for i in items}) == 1:
        street = re.sub(r"\s*\(approx\.\)$", "", items[0]["street"] or street)        # the street's own name, as the map shows it
    label = _places_label(kind, register, uses, street, ward, zone, min_floors, lang)
    if len(items) == 1 and lang == "en":
        label = one(label)
    where = areas[0]["name"] if len(areas) == 1 else T(lang, f"{len(areas)} areas", f"{len(areas)} பகுதிகள்")
    filters = {"kind": kind, "register": register, "use": use, "min_floors": min_floors, "max_floors": max_floors,
               "floors_measured": floors_measured, "street": street, "ward": ward, "zone": zone,
               "area": areas[0]["slug"] if len(areas) == 1 else "all", "confidence": confidence}
    n = len(items)
    result = {"type": "places", "label": label, "filters": filters, "total": n,
              "items": [{k: v for k, v in it.items() if k in ("kind", "area", "id", "street", "lat", "lon", "title")} for it in items[:KEEP_RESULT]]}
    card = {"type": "places", "headline": f"{n}", "label": label, "where": short_area(where), "total": n,
            "items": items[:SHOW_ITEMS], "more": max(0, n - SHOW_ITEMS), "kind": kind,
            # "Show on map" / "Open list": all of them (D92: up to 1,000, so a list opens exactly these)
            "all": [{"kind": i["kind"], "area": i["area"], "id": i["id"]} for i in items[:1000]],
            "list": _list_preset(kind, register, uses, street, areas, lang, label=label,
                                 exact=not (uses or min_floors or max_floors or floors_measured is not None or ward is not None
                                            or zone or confidence)),
            "why": {"source": T(lang, "The street-photo analysis of each area, compared with the property and asset registers (sample data).",
                                "ஒவ்வொரு பகுதியின் தெருப் புகைப்பட ஆய்வு, சொத்து மற்றும் சொத்துப் பதிவேடுகளுடன் ஒப்பீடு (மாதிரித் தரவு)."),
                    "rule": label, "scanned": total_scanned}}
    card["noun"] = _noun(kind, uses, n, lang)
    facts = {"count": n, "what": label, "where": q(where), "scanned": total_scanned,
             "first": [{"street": q(i["street"]), "reason": q(i.get("reason"))} for i in items[:5]],
             "streets": _street_counts(items)}
    # D91: "how many buildings did we check" — the map's own Overture line beside the count (373 · about 770 visible)
    if (kind == "buildings" and register in (None, "any") and not (uses or street or ward is not None or zone or min_floors
                                                                    or max_floors or confidence) and len(areas) == 1):
        try:
            ov = ctx.inner.get(f"/areas/{areas[0]['slug']}").get("overture_coverage") or {}
        except ToolError:
            ov = {}
        if ov.get("available") and ov.get("y_visible") and ov.get("x_analysed") == n:
            card["note"] = T(lang, f"About {ov['y_visible']:,} buildings are visible from these streets (Overture estimate).",
                             f"இந்தத் தெருக்களிலிருந்து சுமார் {ov['y_visible']:,} கட்டடங்கள் தெரிகின்றன (Overture மதிப்பீடு).")
            facts["visible_from_streets_estimate"] = ov["y_visible"]
    if n == 0:
        card = {"type": "notice", "tone": "empty",
                "text": T(lang, f"No {label[:1].lower() + label[1:]} in {short_area(where)}.", f"{short_area(where)} இல் {label} இல்லை."),
                "next": T(lang, "Try another street, or ask without the filter.", "வேறு தெருவைக் கேளுங்கள், அல்லது வடிகட்டி இல்லாமல் கேளுங்கள்.")}
    return out(card, facts, result if n else None)


def _noun(kind, uses, n, lang):
    """the collapsed row of an answer: "6 shops ▸" """
    if kind == "buildings":
        en = ("shop", "shops") if uses == ["commercial", "mixed"] else ("house", "houses") if uses == ["residential"] else ("building", "buildings")
        ta = "கடைகள்" if uses == ["commercial", "mixed"] else "வீடுகள்" if uses == ["residential"] else "கட்டடங்கள்"
    else:
        en = {"poles": ("pole", "poles"), "streetlights": ("streetlight", "streetlights"),
              "dark_stretches": ("dark stretch", "dark stretches")}[kind]
        ta = {"poles": "கம்பங்கள்", "streetlights": "தெருவிளக்குகள்", "dark_stretches": "இருண்ட பகுதிகள்"}[kind]
    return T(lang, en[0] if n == 1 else en[1], ta)


SINGULAR = {"Shops": "Shop", "Houses": "House", "Buildings": "Building", "Poles": "Pole", "Streetlights": "Streetlight",
            "Possible dark stretches": "Possible dark stretch", "work orders": "work order", "Work orders": "Work order"}


def one(label):
    """'Shops not in register' -> 'Shop not in register' (a count of one)"""
    for k, v in SINGULAR.items():
        if label.startswith(k) or f" {k}" in label:
            return label.replace(k, v, 1).replace("that differ ", "that differs ").replace("that match ", "that matches ")
    return label


def short_area(name):
    return re.sub(r"^Unseen (street|area):\s*", "", name or "")


def _street_counts(items):
    c = {}
    for i in items:
        c[i["street"] or "?"] = c.get(i["street"] or "?", 0) + 1
    return [{"street": q(k), "n": v} for k, v in sorted(c.items(), key=lambda kv: -kv[1])[:6]]


def _place_item(b, okind, slug, kind, lang):
    if okind == "building":
        at = b.get("attributes") or {}
        u = (at.get("use") or {}).get("value")
        fl = (at.get("floors") or {}).get("value")
        nm = at.get("name") or {}
        title = nm.get("value") if nm.get("quality") == "good" and nm.get("value") else None
        bits = [T(lang, (u or "use not known").capitalize(), USE_TA.get(u, "பயன் தெரியவில்லை"))]
        if fl:
            bits.append(T(lang, f"{fl} floor{'s' if fl != 1 else ''}", f"{fl} மாடி"))
        reasons = b.get("reasons") or []
        reason = (plain_reason_ta if lang == "ta" else plain_reason)(reasons[0]) if reasons else None
        return {"kind": "building", "area": slug, "id": b["id"], "street": b.get("street"), "lat": b.get("lat"), "lon": b.get("lon"),
                "title": title, "what": " · ".join(bits), "conf": conf_of(b), "reason": reason, "photo": photo_of(b, "building"),
                "match": b.get("match_status")}
    if okind == "asset":
        reg = (b.get("register") or {}).get("status")
        what = T(lang, "Streetlight" if b.get("type") == "streetlight" else "Pole, no lamp seen",
                 "தெருவிளக்கு" if b.get("type") == "streetlight" else "கம்பம், விளக்கு இல்லை")
        reason = {"unrecorded_asset": T(lang, "Not in the asset register", "சொத்துப் பதிவேட்டில் இல்லை"),
                  "discrepancy": T(lang, "Differs from the asset register", "பதிவேட்டிலிருந்து வேறுபடுகிறது"),
                  "matched": T(lang, "Matches the register", "பதிவேட்டுடன் பொருந்துகிறது"),
                  "unconfirmed_detection": T(lang, "Seen once: needs a check", "ஒருமுறை மட்டும் கண்டது: சரிபார்க்க வேண்டும்")}.get(reg)
        return {"kind": "asset", "area": slug, "id": b["id"], "street": b.get("street"), "lat": b.get("lat"), "lon": b.get("lon"),
                "title": None, "what": what, "conf": b.get("confidence") or "medium", "reason": reason, "photo": photo_of(b, "asset")}
    g = b.get("_geom") or {}
    co = g.get("coordinates") or []
    mid = co[len(co) // 2] if co else [None, None]
    ln = b.get("length_m")
    return {"kind": "dark_stretch", "area": slug, "id": b["id"], "street": b.get("street"), "lat": mid[1], "lon": mid[0],
            "title": None, "what": T(lang, f"{round(ln or 0)} m without a streetlight", f"{round(ln or 0)} மீ விளக்கு இல்லை"),
            "conf": "high", "reason": None, "photo": None, "length_m": ln}


def _places_label(kind, register, uses, street, ward, zone, min_floors, lang):
    if kind == "buildings":
        noun = T(lang, "Shops" if uses == ["commercial", "mixed"] else "Houses" if uses == ["residential"] else "Buildings",
                 "கடைகள்" if uses == ["commercial", "mixed"] else "வீடுகள்" if uses == ["residential"] else "கட்டடங்கள்")
    else:
        noun = {"poles": T(lang, "Poles", "கம்பங்கள்"), "streetlights": T(lang, "Streetlights", "தெருவிளக்குகள்"),
                "dark_stretches": T(lang, "Possible dark stretches", "இருண்ட பகுதிகள்")}[kind]
    reg = {"not_in_register": T(lang, "not in the register", "பதிவேட்டில் இல்லை"),
           "differs": T(lang, "that differ from the register", "பதிவேட்டிலிருந்து வேறுபட்டவை"),
           "matches": T(lang, "that match the register", "பதிவேட்டுடன் பொருந்துபவை")}.get(register, "") if kind != "dark_stretches" else ""
    if kind == "buildings" and not reg and not uses:
        noun = T(lang, "Buildings checked", "சரிபார்த்த கட்டடங்கள்")
    bits = [noun] + ([reg] if reg else [])
    if min_floors:
        bits.append(T(lang, f"with {min_floors}+ floors", f"{min_floors}+ மாடி"))
    if street:
        bits.append(T(lang, f"on {street}", f"{street} இல்"))
    if ward is not None:
        bits.append(T(lang, f"in Ward {ward}", f"வார்டு {ward}"))
    if zone:
        bits.append(T(lang, f"in {zone} zone", f"{zone} மண்டலம்"))
    return " ".join(bits)


KPI_OF = {("buildings", None): "buildings_analysed", ("buildings", "not_in_register"): "unmatched_properties",
          ("buildings", "differs"): "buildings_with_discrepancy", ("dark_stretches", None): "streetlight_gaps",
          ("streetlights", None): "streetlights", ("poles", None): "poles"}


def _list_preset(kind, register, uses, street, areas, lang, exact=True, label=None):
    """"Open list": the map's own list on the area. D92: `exact` = the map's filter (a key number, plus the street) is
    exactly this answer, so the app opens that key number's list; otherwise the app lists exactly the answer's objects
    (the card's `all` ids: e.g. 6 shops of the 22 not in the register), never a wider or an older filter."""
    if len(areas) != 1:
        return None
    f = {}
    if kind == "buildings":
        if register in REGISTER:
            f["match"] = REGISTER[register]
    elif kind in ("poles", "streetlights"):
        f = {"subject": "assets", "assetType": kind[:-1]}
    else:
        f = {"gaps": True}
    reg = register if register in ("not_in_register", "differs") else None
    kpi = KPI_OF.get((kind, reg)) if exact and not (kind != "buildings" and register not in (None, "any")) else None
    return {"page": "explore", "area": areas[0]["slug"], "filter": f, "street": street, "exact": bool(kpi), "kpi": kpi,
            "label": label}


# ------------------------------------------------------------------------------------------------ READ: work orders
STATUS_ALIASES = {"open": "open", "with zone": "zone", "zone": "zone", "assigned": "assigned", "visited": "visited",
                  "notice": "notice_drafted", "fixed": "fixed", "closed": "closed", "no issue": "no_issue"}


def list_work_orders(ctx, overdue=None, status=None, zone=None, officer=None, department=None, ward=None,
                     escalated=None, needs_person=None, **_):
    lang = ctx.lang
    params = {"page_size": 200, "overdue": bool(overdue), "escalated": bool(escalated), "needs_person": bool(needs_person)}
    if status:
        params["status"] = STATUS_ALIASES.get(str(status).lower(), str(status).lower())
    if department:
        params["department"] = {"revenue": "revenue", "electrical": "electrical", "town planning": "town_planning",
                                "planning": "town_planning"}.get(str(department).lower(), str(department).lower())
    zname = None
    zone, zward = clean_zone(zone)
    if zward is not None and ward is None:
        ward = zward
    if zone and ctx.p.role == "head":
        params["zone"], zname = resolve_zone(ctx.inner, zone)
    r = ctx.inner.get("/workorders", **params)
    rows = r.get("rows") or []
    if ward is not None:
        rows = [w for w in rows if str(w.get("ward_number")) == str(ward)]
    if officer:
        rows = [w for w in rows if w.get("assigned_to") and _name_match(officer, w["assigned_to"]["name"])]
    # D91: the Orders page's own count (a page of 200 rows is not the total)
    n = len(rows) if (ward is not None or officer) else max(len(rows), int(r.get("total") or 0))
    bits = []
    if overdue:
        bits.append(T(lang, "overdue", "தாமதமான"))
    if escalated:
        bits.append(T(lang, "escalated", "மேலே சென்ற"))
    label = T(lang, "Work orders", "பணி ஆணைகள்") if not bits else T(lang, f"{' '.join(bits).capitalize()} work orders", f"{' '.join(bits)} பணி ஆணைகள்")
    if n == 1 and lang == "en":
        label = one(label)
    scope = r.get("scope_name") or ""
    if zname:
        scope = T(lang, f"{zname} zone", f"{zname} மண்டலம்")
    elif ctx.p.role == "zonal":
        scope = T(lang, f"{ctx.p.zone_name} zone", f"{ctx.p.zone_name} மண்டலம்")
    if officer:
        label += T(lang, f" with {officer}", f" ({officer})")
    items = [_wo_item(w, lang, ctx.p.role) for w in rows[:SHOW_ITEMS]]
    preset = {k: v for k, v in {"overdue": True if overdue else None, "status": params.get("status"), "zone": params.get("zone"),
                                "department": params.get("department"), "escalated": True if escalated else None,
                                "needs_person": True if needs_person else None}.items() if v}
    result = {"type": "orders", "label": label, "total": n, "filters": {"overdue": overdue, "status": status, "zone": zone,
              "officer": officer, "department": department, "ward": ward, "escalated": escalated},
              "items": [{"id": w["id"], "number": w["number"], "area": w["area"], "kind": w["object_type"], "object_id": w["object_id"],
                         "street": w.get("street"), "lat": w.get("lat"), "lon": w.get("lon"), "zone_id": w["zone_id"],
                         "due_date": w.get("due_date"), "assigned_to": (w.get("assigned_to") or {}).get("id")} for w in rows[:KEEP_RESULT]]}
    if not n:
        card = {"type": "notice", "tone": "empty", "text": T(lang, f"No {label.lower()} in {scope}.", f"{scope}: {label} இல்லை."),
                "next": T(lang, "Good news. Ask “Today’s summary” to see what changed.", "நல்ல செய்தி. “இன்றைய சுருக்கம்” என்று கேளுங்கள்.")}
        return out(card, {"count": 0, "what": label, "scope": q(scope)})
    card = {"type": "orders", "headline": f"{n}", "label": label, "where": scope, "total": n, "items": items, "more": max(0, n - SHOW_ITEMS),
            "noun": T(lang, "work order" if n == 1 else "work orders", "பணி ஆணைகள்"),
            "all": [{"kind": w["object_type"], "area": w["area"], "object_id": w["object_id"]} for w in rows[:KEEP_RESULT] if w.get("lat") is not None],
            "list": {"page": "workorders", "filters": preset, "label": label},
            "why": {"source": T(lang, "The work orders you may see, with their due dates (Orders page).", "நீங்கள் பார்க்கக்கூடிய பணி ஆணைகள் (ஆணைகள் பக்கம்)."),
                    "rule": T(lang, "Overdue = past the due date and not closed.", "தாமதம் = கடைசி நாள் கடந்தும் மூடப்படாதது.") if overdue else label}}
    by_zone = {}
    for w in rows:
        by_zone[w.get("zone_name") or "?"] = by_zone.get(w.get("zone_name") or "?", 0) + 1
    by_person = {}
    for w in rows:
        k = (w.get("assigned_to") or {}).get("name") or "nobody"
        by_person[k] = by_person.get(k, 0) + 1
    facts = {"count": n, "what": label, "scope": q(scope), "by_zone": by_zone, "by_person": {q(k): v for k, v in by_person.items()},
             "first": [{"number": w["number"], "street": q(w.get("street")), "due": (w.get("due") or {}).get("label")} for w in rows[:5]]}
    return out(card, facts, result)


def _name_match(want, have):
    w, h = _tokens(want), _tokens(have)
    return bool(w) and all(any(x.startswith(t) for x in h) for t in w)


def _wo_item(w, lang, role):
    due = w.get("due") or {}
    who = (w.get("assigned_to") or {}).get("name")
    zone = w.get("zone_name")
    if lang == "ta":                                          # D98 (P14): "North Bill Collector 1" -> "வடக்கு வரி வசூலர் 1"
        from . import tamilnames
        who, zone = (tamilnames.person(who) or who) if who else who, tamilnames.zone(zone) if zone else zone
    return {"id": w["id"], "number": None if role == "field" else w["number"], "title": w.get("title"), "street": w.get("street"),
            "zone": zone, "due_state": due.get("state"), "due_label": due.get("label"), "who": who,
            "status": w.get("status_label"), "kind": w.get("object_type"), "area": w.get("area"), "object_id": w.get("object_id"),
            "lat": w.get("lat"), "lon": w.get("lon")}


# ------------------------------------------------------------------------------------------------ READ: the rest
def zone_stats(ctx, sort="overdue", **_):
    lang = ctx.lang
    r = ctx.inner.get("/scorecard")
    zones = [z for z in r.get("zones") or [] if z.get("metrics")]
    if not zones:
        return out({"type": "notice", "tone": "empty", "text": T(lang, "No zone has work orders yet.", "எந்த மண்டலத்திலும் பணி ஆணை இல்லை.")})
    key = {"overdue": lambda z: -z["metrics"]["overdue"], "on_time": lambda z: -(z["metrics"]["pct_on_time"] or 0)}.get(sort, lambda z: -z["metrics"]["overdue"])
    zones.sort(key=key)
    top = zones[0]
    rows = [{"label": T(lang, f"{z['name']} zone", f"{z['name']} மண்டலம்"),
             "value": z["metrics"]["overdue"],
             "sub": T(lang, f"{z['metrics']['pct_on_time']}% on time" if z["metrics"]["pct_on_time"] is not None else "nothing closed yet",
                      f"{z['metrics']['pct_on_time']}% நேரத்தில்" if z["metrics"]["pct_on_time"] is not None else "இன்னும் மூடவில்லை"),
             "list": {"page": "workorders", "filters": {"overdue": True, **({"zone": z["id"]} if ctx.p.role == "head" else {})},
                      "label": f"{z['name']} · overdue"}} for z in zones]
    if sort == "on_time":
        head = T(lang, f"{top['name']} zone closes the most work on time", f"{top['name']} மண்டலம் அதிகம் நேரத்தில் முடிக்கிறது")
    else:
        head = T(lang, f"{top['name']} zone has the most overdue work", f"{top['name']} மண்டலத்தில் அதிக தாமதப் பணிகள்")
    card = {"type": "stat", "headline": head, "value": top["metrics"]["overdue"],
            "value_label": T(lang, "overdue", "தாமதம்"), "rows": rows, "page": "scorecard",
            "why": {"source": T(lang, "Zone scorecard: counted from the work orders themselves.", "மண்டல மதிப்பெண்: பணி ஆணைகளிலிருந்து எண்ணப்பட்டது."),
                    "rule": r.get("ranked_by")}}
    facts = {"zones": [{"zone": z["name"], "overdue": z["metrics"]["overdue"], "pct_on_time": z["metrics"]["pct_on_time"],
                        "escalated": z["metrics"]["escalated"], "open": z["metrics"]["open"]} for z in zones]}
    return out(card, facts)


def today_summary(ctx, **_):
    lang = ctx.lang
    if ctx.p.role == "field":
        return next_job(ctx, summary=True)
    r = ctx.inner.get("/briefing")
    lines = r.get("lines") or []
    TA = {"visits": "களப் பார்வைகள் முடிந்தன", "overdue": "தாமதமான பணி ஆணைகள்", "flagged": "சரிபார்க்க வேண்டிய பார்வைகள்",
          "mismatches": "பதிவேட்டில் இல்லாத புதிய கட்டடங்கள்", "requests": "காத்திருக்கும் ஆய்வுக் கோரிக்கைகள்"}
    rows = [{"label": T(lang, l["text"], f"{l['n']} {TA.get(l['key'], '')}"), "value": l["n"], "sub": l.get("sub") if lang != "ta" else None,
             "link": l.get("link")} for l in lines]
    busy = [l for l in lines if l["n"]]
    head = T(lang, "Since your last visit" if busy else "Nothing new since your last visit",
             "உங்கள் கடைசி வருகைக்குப் பின்" if busy else "கடைசி வருகைக்குப் பின் புதிதாக ஏதும் இல்லை")
    card = {"type": "stat", "headline": head, "rows": rows, "page": "today",
            "why": {"source": T(lang, "The Today card: counted since your last visit before today.", "இன்றைய அட்டை: இன்றுக்கு முந்தைய உங்கள் கடைசி வருகையிலிருந்து."),
                    "rule": None}}
    return out(card, {"lines": [{"what": l["key"], "n": l["n"]} for l in lines], "scope": q(r.get("scope"))})


def notifications(ctx, unread_only=True, **_):
    lang = ctx.lang
    r = ctx.inner.get("/notifications", limit=30)
    items = [n for n in r.get("items") or [] if not unread_only or not n["read"]]
    if not items:
        return out({"type": "notice", "tone": "empty", "text": T(lang, "No unread notifications.", "படிக்காத அறிவிப்புகள் இல்லை.")},
                   {"unread": 0})
    card = {"type": "notes", "headline": f"{r.get('unread', 0)}", "label": T(lang, "unread notifications", "படிக்காத அறிவிப்புகள்"),
            "items": [{"id": n["id"], "title": n["title"], "body": n.get("body"), "at": n["at"], "wo": n.get("work_order_id")} for n in items[:SHOW_ITEMS]],
            "more": max(0, len(items) - SHOW_ITEMS)}
    return out(card, {"unread": r.get("unread", 0), "first": [{"title": q(n["title"]), "body": q(n.get("body"))} for n in items[:5]]},
               {"type": "notifications", "label": "notifications", "total": len(items), "items": [{"id": n["id"]} for n in items]})


def _target(ctx, order=None):
    """the object a question points at: a named work order, the open one, or the selection. A number counts as a work
    order only when it looks like one (WO-N-0012) or the person typed that very number ("assign 12 to Ravi")"""
    o = str(order or "").upper().replace(" ", "")
    typed = set(re.findall(r"\d+", ctx.question or ""))
    if order and (re.match(r"^WO-?[A-Z]-?\d{1,5}$", o) or (o.isdigit() and o in typed)):
        num = o
        digits = re.findall(r"\d+", num)[-1]
        rows = ctx.inner.get("/workorders", page_size=200).get("rows") or []
        hit = next((w for w in rows if w["number"].upper() == num), None) or next(
            (w for w in rows if re.findall(r"\d+", w["number"])[-1:] == [digits.zfill(4)]
             and (not re.match(r"WO-[A-Z]-", num) or w["number"].upper().startswith(num[:5]))), None)
        if not hit:
            raise ToolError(f"No work order {order} in your scope.")
        return {"kind": "work_order", "id": hit["id"], "row": hit}
    if ctx.work_order:
        return {"kind": "work_order", "id": ctx.work_order}
    if ctx.selected:
        return dict(ctx.selected)
    raise ToolError(T(ctx.lang, "Open a building, a pole or a work order first, then ask again.",
                      "முதலில் ஒரு கட்டடம், கம்பம் அல்லது பணி ஆணையைத் திறந்து, மீண்டும் கேளுங்கள்."))


def property_timeline(ctx, order=None, **_):
    lang = ctx.lang
    t = _target(ctx, order)
    if t["kind"] == "work_order":
        w = ctx.inner.get(f"/workorders/{t['id']}")
        kind, area, oid = w["object_type"], w["area"], w["object_id"]
    else:
        kind, area, oid = {"building": "building", "pole": "asset", "streetlight": "asset", "asset": "asset",
                           "streetlight_gap": "dark_stretch", "dark_stretch": "dark_stretch"}.get(t["kind"], t["kind"]), t["area"], t["id"]
    r = ctx.inner.get(f"/timeline/{kind}/{area}/{oid}")
    ev = r.get("events") or []
    card = {"type": "timeline", "headline": r.get("title"), "street": r.get("street"),
            "events": [{"at": e.get("at"), "title": e.get("title"), "cat": e.get("cat"), "future": bool(e.get("future"))} for e in ev[-6:]],
            "open": {"page": "timeline", "section": f"{kind}~{area}~{oid}"}, "total": len(ev),
            "why": {"source": T(lang, "Property timeline: the analysis, office decisions and field visits.", "சொத்து வரலாறு: ஆய்வு, அலுவலக முடிவுகள், களப் பார்வைகள்."), "rule": None}}
    return out(card, {"title": q(r.get("title")), "events": [{"title": q(e.get("title")), "cat": e.get("cat")} for e in ev[-8:]]})


def explain_this(ctx, order=None, **_):
    """"why is this red?": the selected building / pole / work order, in plain words, with its evidence"""
    lang = ctx.lang
    t = _target(ctx, order)
    if t["kind"] == "work_order":
        w = ctx.inner.get(f"/workorders/{t['id']}")
        due = w.get("due") or {}
        lines = [w.get("check")] + ([T(lang, f"Due {w['due_date']} · {due.get('label')}", f"கடைசி நாள் {w['due_date']} · {due.get('label')}")] if w.get("due_date") else [])
        card = {"type": "why", "headline": w.get("title"), "street": w.get("street"), "lines": [x for x in lines if x],
                "status": w.get("status_label"), "open": {"page": "workorders", "section": str(w["id"])},
                "why": {"source": T(lang, "The work order and its finding.", "பணி ஆணையும் அதன் கண்டுபிடிப்பும்."), "rule": w.get("route_rule")}}
        return out(card, {"title": q(w.get("title")), "status": w.get("status_label"), "due": due.get("label"), "check": q(w.get("check"), 200)})
    kind, area, oid = t["kind"], t["area"], t["id"]
    if kind == "building":
        r = ctx.inner.get(f"/buildings/{area}/{oid}")
        b = r.get("building") or {}
        st = b.get("match_status")
        colour = colour_line(st, lang)
        if (b.get("review") or {}).get("status") == "pending":
            colour += T(lang, " The dashed outline means it is waiting for review.", " கோட்டு எல்லை = மதிப்பாய்வுக்குக் காத்திருக்கிறது.")
        reasons = [(plain_reason_ta if lang == "ta" else plain_reason)(x) for x in b.get("reasons") or []
                   if x != "building has no record" or st == "no_record"]
        reg = b.get("register") or {}
        recline = (T(lang, f"Register record: {reg.get('record_use') or '—'}, {reg.get('record_floors') or '—'} floor(s)",
                     f"பதிவேடு: {USE_TA.get(reg.get('record_use'), reg.get('record_use') or '—')}, {reg.get('record_floors') or '—'} மாடி")
                   if reg.get("property_id") else T(lang, "No register record near it.", "அருகில் பதிவேட்டுப் பதிவு இல்லை."))
        card = {"type": "why", "headline": colour, "street": b.get("street"), "lines": [x for x in reasons if x] + [recline],
                "photo": photo_of(b, "building"), "item": {"kind": "building", "area": area, "id": oid, "lat": b.get("lat"), "lon": b.get("lon")},
                "why": {"source": T(lang, "Street View photo analysis + the property register (sample data).", "தெருப் புகைப்பட ஆய்வு + சொத்துப் பதிவேடு (மாதிரித் தரவு)."),
                        "rule": T(lang, "Matched to the nearest register record of the same building.", "அதே கட்டடத்தின் அருகிலுள்ள பதிவுடன் ஒப்பிடப்பட்டது.")}}
        return out(card, {"status": st, "colour": colour, "reasons": [q(x) for x in reasons], "street": q(b.get("street"))})
    if kind in ("dark_stretch", "streetlight_gap"):
        g = ctx.inner.get(f"/areas/{area}/geojson", layers="gaps")
        f = next((x["properties"] for x in g.get("features") or [] if str(x["properties"].get("id")) == str(oid)), None)
        if not f:
            raise ToolError(T(lang, "I couldn’t find that stretch.", "அந்தப் பகுதி கிடைக்கவில்லை."))
        head = T(lang, f"Dark line — about {round(f.get('length_m') or 0)} m with no streetlight seen (more than 60 m between lamps).",
                 f"இருண்ட கோடு — சுமார் {round(f.get('length_m') or 0)} மீ விளக்கு இல்லை (60 மீ-க்கு மேல் இடைவெளி).")
        card = {"type": "why", "headline": head, "street": f.get("street"), "lines": [],
                "why": {"source": T(lang, "Street View photo analysis: streetlights seen along the road.", "தெருப் புகைப்பட ஆய்வு."), "rule": None}}
        return out(card, {"colour": head})
    if kind in ("pole", "streetlight", "asset"):
        r = ctx.inner.get(f"/assets/{area}/{oid}")
        a = r.get("asset") or {}
        it = _place_item(a, "asset", area, "poles", lang)
        it["what"] = (T(lang, "Orange lamp — a streetlight.", "ஆரஞ்சு விளக்கு — தெருவிளக்கு.") if a.get("type") == "streetlight"
                      else T(lang, "Small grey dot — a pole with no lamp seen.", "சிறிய சாம்பல் புள்ளி — விளக்கு இல்லாத கம்பம்."))
        card = {"type": "why", "headline": it["what"], "street": a.get("street"), "lines": [x for x in [it["reason"],
                T(lang, f"Seen by {a.get('cameras_used') or a.get('n_detections') or 1} camera(s)", f"{a.get('cameras_used') or 1} கேமராவில் கண்டது")] if x],
                "photo": photo_of(a, "asset"), "item": {"kind": "asset", "area": area, "id": oid, "lat": a.get("lat"), "lon": a.get("lon")},
                "why": {"source": T(lang, "Street View photo analysis + the asset register (sample data).", "தெருப் புகைப்பட ஆய்வு + சொத்துப் பதிவேடு (மாதிரித் தரவு)."), "rule": None}}
        return out(card, {"what": it["what"], "reason": it["reason"]})
    raise ToolError(T(lang, "Open a building or a pole first, then ask “why”.", "முதலில் ஒரு கட்டடத்தைத் திறந்து “ஏன்” என்று கேளுங்கள்."))


def colour_line(status, lang):
    """D91: the map key's own words (components/Key.tsx, design/tokens.ts): one status, one colour, never two"""
    return {"no_record": T(lang, "Pink — it is not in the property register.", "இளஞ்சிவப்பு — சொத்துப் பதிவேட்டில் இல்லை."),
            "discrepancy": T(lang, "Light blue — it is in the register, but the register differs from what the photo shows.",
                             "வெளிர் நீலம் — பதிவேட்டில் உள்ளது, ஆனால் புகைப்படத்தில் தெரிவது வேறு."),
            "matched": T(lang, "Grey — it matches the register (no difference found).", "சாம்பல் — பதிவேட்டுடன் பொருந்துகிறது (வேறுபாடு இல்லை).")
            }.get(status, T(lang, "It has no register check yet.", "இதற்கு இன்னும் பதிவேட்டுச் சரிபார்ப்பு இல்லை."))


def owner_answers(ctx, days=7, **_):
    lang = ctx.lang
    r = ctx.inner.get("/owner-answers", limit=100)
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc)
    rows = [x for x in r.get("rows") or [] if x.get("answered_at")
            and (now - datetime.fromisoformat(x["answered_at"])).days < int(days or 7)]
    if not rows:
        return out({"type": "notice", "tone": "empty", "text": T(lang, f"No owner answers in the last {days} days.", f"கடந்த {days} நாட்களில் உரிமையாளர் பதில் இல்லை."),
                    "next": T(lang, "Open a building work order and use “Ask the owner”.", "கட்டடப் பணி ஆணையில் “உரிமையாளரிடம் கேள்” பயன்படுத்துங்கள்.")}, {"count": 0})
    conf = sum(1 for x in rows if x["status"] == "confirmed")
    card = {"type": "orders", "headline": f"{len(rows)}", "label": T(lang, f"owner answers · {conf} confirmed · {len(rows) - conf} disputed",
                                                                  f"உரிமையாளர் பதில்கள் · {conf} உறுதி · {len(rows) - conf} மறுப்பு"),
            "where": T(lang, f"last {days} days", f"கடந்த {days} நாட்கள்"),
            "items": [{"id": x["work_order_id"], "number": x["number"], "title": x["label"] + (f": {x['what_text']}" if x.get("what_text") else ""),
                       "street": x.get("street"), "zone": x.get("zone_name"), "due_label": None} for x in rows[:6]],
            "more": max(0, len(rows) - 6), "list": {"page": "owners"},
            "why": {"source": T(lang, "Answers owners sent from their self-check link.", "உரிமையாளர்கள் இணைப்பின் மூலம் அனுப்பிய பதில்கள்."), "rule": None}}
    return out(card, {"count": len(rows), "confirmed": conf, "disputed": len(rows) - conf,
                      "first": [{"number": x["number"], "status": x["status"], "what": q(x.get("what_text")), "note": q(x.get("note"))} for x in rows[:5]]})


def analysis_requests(ctx, status=None, **_):
    lang = ctx.lang
    r = ctx.inner.get("/requests", status=status)
    rows = r.get("rows") or []
    if not rows:
        return out({"type": "notice", "tone": "empty", "text": T(lang, "No analysis requests.", "ஆய்வுக் கோரிக்கைகள் இல்லை.")}, {"count": 0})
    card = {"type": "requests", "headline": f"{r.get('waiting', 0)}", "label": T(lang, "waiting for a decision", "முடிவுக்குக் காத்திருக்கின்றன"),
            "items": [{"id": x["id"], "number": x["number"], "street": x["street"], "zone": x.get("zone_name"), "status": x["status_label"],
                       "who": x.get("requested_by"), "ward": x.get("ward_name")} for x in rows[:6]],
            "more": max(0, len(rows) - 6), "list": {"page": "requests"},
            "why": {"source": T(lang, "Analysis requests from zonal offices.", "மண்டல அலுவலகக் கோரிக்கைகள்."),
                    "rule": T(lang, "Approving starts nothing: Start on the map shows the cost first.", "ஒப்புதல் எதையும் தொடங்காது: வரைபடத்தில் செலவு முதலில் காட்டப்படும்.")}}
    return out(card, {"waiting": r.get("waiting", 0), "counts": r.get("counts"),
                      "first": [{"number": x["number"], "street": q(x["street"]), "status": x["status"], "zone": x.get("zone_name"), "note": q(x.get("note"))} for x in rows[:6]]},
               {"type": "requests", "label": "requests", "total": len(rows), "items": [{"id": x["id"], "number": x["number"], "status": x["status"]} for x in rows]})


def analysis_jobs(ctx, **_):
    lang = ctx.lang
    r = ctx.inner.get("/jobs")
    jobs = r.get("jobs") or []
    if not jobs:
        return out({"type": "notice", "tone": "empty", "text": T(lang, "No analyses yet.", "இன்னும் ஆய்வுகள் இல்லை.")}, {"count": 0})
    items = [{"id": j.get("id"), "street": j.get("street") or j.get("name"), "status": j.get("display_status") or j.get("status")} for j in jobs[:6]]
    card = {"type": "requests", "headline": f"{len(jobs)}", "label": T(lang, "analyses", "ஆய்வுகள்"), "items": items,
            "more": max(0, len(jobs) - 6), "list": {"page": "jobs"}, "why": {"source": T(lang, "The Jobs page.", "வேலைகள் பக்கம்."), "rule": None}}
    return out(card, {"count": len(jobs), "first": [{"street": q(i["street"]), "status": i["status"]} for i in items]})


def coverage_estimate(ctx, wards=None, **_):
    """coverage (free metadata) and cost for wards — the Analyse flow's steps 2-3; nothing is started"""
    lang = ctx.lang
    ws = sorted({int(w) for w in (wards or []) if str(w).isdigit()})[:20]
    if not ws:
        raise ToolError(T(lang, "Say which wards, e.g. “cost for ward 12”.", "எந்த வார்டு என்று சொல்லுங்கள், எ.கா. “வார்டு 12 செலவு”."))
    est = ctx.inner.post("/setup/estimate", {"wards": ws}, timeout=60)
    cov = est.get("coverage") or {}
    sv = cov.get("street_view") or {}
    cost = est
    rows = [{"label": T(lang, "Street View", "தெருப் புகைப்படம்"), "value": f"{sv.get('km_with', '—')} / {sv.get('km_total', '—')} km"},
            {"label": T(lang, "Photos", "புகைப்படங்கள்"), "value": est.get("images")},
            {"label": "Google", "value": _usd(cost.get("google_usd"))},
            {"label": "Amazon Nova", "value": _usd(cost.get("nova_usd"))},
            {"label": "EC2", "value": _usd(cost.get("ec2_usd"))}]
    card = {"type": "stat", "headline": T(lang, f"Ward{'s' if len(ws) > 1 else ''} {', '.join(map(str, ws))}: coverage and cost",
                                          f"வார்டு {', '.join(map(str, ws))}: வசதி மற்றும் செலவு"),
            "rows": [r for r in rows if r["value"] not in (None, "")], "analyse": {"wards": ws},
            "why": {"source": T(lang, "Free Street View metadata + the measured rates of earlier analyses. Nothing was started.",
                                "இலவச தெருப் புகைப்படத் தகவல் + முந்தைய ஆய்வுகளின் அளவீடுகள். எதுவும் தொடங்கவில்லை."), "rule": (est.get("basis") or {}).get("text")}}
    return out(card, {"wards": ws, "km_with": sv.get("km_with"), "km_total": sv.get("km_total"), "photos": est.get("images"),
                      "google_usd": cost.get("google_usd"), "nova_usd": cost.get("nova_usd"), "ec2_usd": cost.get("ec2_usd")})


def _usd(v):
    return None if v is None else f"${v:,.2f}" if v >= 0.01 or v == 0 else f"${v:.4f}"


# ------------------------------------------------------------------------------------------------ GUIDE
GUIDES = {
    "head": ["create_work_order", "send_to_zone", "analyse_street", "approve_request", "change_due_date", "ask_owner",
             "review_item", "download_notices", "read_notifications"],
    "zonal": ["create_work_order", "assign_officer", "request_analysis", "change_due_date", "ask_owner", "check_visit_photo",
              "review_item", "download_notices", "read_notifications"],
    "field": ["submit_visit", "start_route", "read_notifications", "switch_language"],
}


def guide(ctx, topic=None, **_):
    lang = ctx.lang
    allowed = GUIDES.get(ctx.p.role, [])
    if topic not in allowed:
        topic = next((g for g in allowed if topic and (topic in g or g.split("_")[0] in str(topic))), None)
    if not topic:
        return out({"type": "help", "page": ctx.page}, {"guides": allowed}, client={"help": ctx.page})
    return out({"type": "guide", "topic": topic}, {"topic": topic}, client={"guide": topic})


def page_help(ctx, page=None, **_):
    pg = page if page in ("explore", "review", "workorders", "visits", "scorecard", "timeline", "requests", "settings",
                          "audit", "trust", "hood", "jobs", "field") else ctx.page
    return out({"type": "help", "page": pg}, {"page": pg})


# D92: "How do I …?" — a specific answer for that task: one sentence (the answer) and at most four short steps, in the
# words the screen uses; a walkthrough button where one exists. topic: (English sentence, Tamil sentence, English steps,
# Tamil steps, walkthrough topic or None).
HOWTO = {
    "building_names": (
        "Tap a building on the map: its panel shows the shop name read from the sign, on the “Sign” line.",
        "வரைபடத்தில் கட்டடத்தைத் தட்டுங்கள்: அதன் விவரப் பலகையில் பெயர்ப்பலகையிலிருந்து படித்த கடைப் பெயர் தெரியும்.",
        ["Zoom in until you see the building shapes, then tap one.", "In its panel, “What we saw” → “Sign” is the name read from the signboard.",
         "“No sign read” means no clear sign was in the photos.", "To list every name read clearly, tap “Shop names read clearly” in the numbers at the top."],
        ["கட்டட வடிவங்கள் தெரியும் வரை பெரிதாக்கி, ஒன்றைத் தட்டுங்கள்.", "விவரப் பலகையில், பார்த்தவை பகுதியில் பலகையிலிருந்து படித்த பெயர் இருக்கும்.",
         "பெயர் இல்லை என்றால், படங்களில் தெளிவான பலகை கிடைக்கவில்லை.", "தெளிவாகப் படித்த எல்லாப் பெயர்களையும் பார்க்க, மேலே உள்ள எண்களில் கடைப் பெயர்கள் எண்ணைத் தட்டுங்கள்."],
        None),
    "building_photo": (
        "Tap the building: its panel opens with the Street View photo it was checked from, the building boxed.",
        "கட்டடத்தைத் தட்டுங்கள்: அது சரிபார்க்கப்பட்ட தெருப் புகைப்படம், கட்டடத்தைச் சுற்றிய பெட்டியுடன் திறக்கும்.",
        ["Tap the building on the map, or “Open” on a row of my list.", "The photo at the top of its panel is the view it was checked from, with a box around it."],
        ["வரைபடத்தில் கட்டடத்தைத் தட்டுங்கள், அல்லது என் பட்டியலில் “திற” அழுத்துங்கள்.", "பலகையின் மேலே உள்ள படம் சரிபார்த்த பார்வை, கட்டடத்தைச் சுற்றி பெட்டியுடன்."],
        None),
    "see_not_in_register": (
        "Tap “Not in register” in the numbers at the top of the map: the map and the list show only those buildings.",
        "வரைபடத்தின் மேலே உள்ள எண்களில் “பதிவேட்டில் இல்லை” என்பதைத் தட்டுங்கள்: அந்தக் கட்டடங்கள் மட்டும் தெரியும்.",
        ["The pink buildings on the map are the same ones.", "Tap a row to see its photo and why it was flagged."],
        ["வரைபடத்தில் இளஞ்சிவப்புக் கட்டடங்களும் அவையே.", "ஒரு வரியைத் தட்டினால் அதன் படமும் காரணமும் தெரியும்."],
        None),
    "see_dark": (
        "Tap “Possible dark stretches” in the numbers at the top of the map: the list shows each stretch, longest first.",
        "வரைபடத்தின் மேலே உள்ள எண்களில் “இருண்ட பகுதிகள்” என்பதைத் தட்டுங்கள்: நீளமானது முதலில் வரும்.",
        ["A dark stretch is 60 m or more of street with no streetlight seen.", "Tap one to see it on the map."],
        ["60 மீ அல்லது அதற்கு மேல் தெருவிளக்கு காணாத பகுதி இருண்ட பகுதி.", "ஒன்றைத் தட்டினால் வரைபடத்தில் தெரியும்."],
        None),
    "see_overdue": (
        "Open Work orders and tap “Overdue”: the list shows only the late work.",
        "பணி ஆணைகள் பக்கத்தைத் திறந்து “தாமதம்” என்பதைத் தட்டுங்கள்: தாமதமான வேலை மட்டும் தெரியும்.",
        ["Work orders is in the menu on the left.", "Tap an order to see who has it and its history."],
        ["பணி ஆணைகள் இடப்புற மெனுவில் உள்ளது.", "ஒரு ஆணையைத் தட்டினால் யாரிடம் உள்ளது, வரலாறு தெரியும்."],
        None),
    "see_history": (
        "Tap a building, or open a work order, then press “View timeline”: everything that happened to it, in order.",
        "ஒரு கட்டடத்தைத் தட்டுங்கள் அல்லது பணி ஆணையைத் திறங்கள், பிறகு “வரலாறு” அழுத்துங்கள்: நடந்தவை எல்லாம் வரிசையாகத் தெரியும்.",
        ["The timeline shows what the system found, what the office decided and what field staff saw."],
        ["அமைப்பு கண்டது, அலுவலகம் முடிவு செய்தது, களப் பணியாளர் பார்த்தது எல்லாம் அதில் இருக்கும்."],
        None),
    "colours": (
        "The map key at the bottom left explains each colour: pink = not in the register, light blue = differs, grey = matches.",
        "கீழ் இடது மூலையில் உள்ள வரைபடக் குறிப்பு நிறங்களை விளக்கும்: இளஞ்சிவப்பு = பதிவேட்டில் இல்லை, வெளிர் நீலம் = வேறுபடுகிறது, சாம்பல் = பொருந்துகிறது.",
        ["A dashed outline means it is waiting for a person to check.", "Select a building and ask me “Why this colour?” for that one."],
        ["கோடிட்ட விளிம்பு என்றால் ஒருவர் சரிபார்க்கக் காத்திருக்கிறது.", "ஒரு கட்டடத்தைத் தேர்ந்தெடுத்து “இது ஏன் இந்த நிறம்?” என்று என்னிடம் கேளுங்கள்."],
        None),
    "one_street": (
        "Click a street on the map, or pick it under “By street” in “What stands out”: everything then shows that street only.",
        "வரைபடத்தில் ஒரு தெருவைத் தட்டுங்கள்: எல்லா எண்களும் பட்டியலும் அந்தத் தெருவுக்கு மட்டும் மாறும்.",
        ["The street’s name appears at the top with an × to show all streets again."],
        ["தெருவின் பெயர் மேலே தெரியும்; × அழுத்தினால் எல்லாத் தெருக்களும் மீண்டும் வரும்."],
        None),
    "download_report": (
        "Open “What stands out” on the map and press “Report”: PDF, Excel, GeoJSON or Shapefile.",
        "வரைபடத்தில் சுருக்கப் பலகையைத் திறந்து அறிக்கைப் பொத்தானை அழுத்துங்கள்: PDF, Excel, GeoJSON அல்லது Shapefile.",
        ["With a street selected, the button is “Street report”: the same files for that street only."],
        ["ஒரு தெருவைத் தேர்ந்தெடுத்திருந்தால், அந்தத் தெருவுக்கு மட்டும் அறிக்கை கிடைக்கும்."],
        None),
    "switch_area": (
        "Tap the area’s name at the top left of the map and pick another analysed area.",
        "வரைபடத்தின் மேல் இடது மூலையில் பகுதியின் பெயரைத் தட்டி, ஆய்வு செய்த வேறு பகுதியைத் தேர்ந்தெடுங்கள்.",
        [], [], None),
    "theme": (
        "The sun / moon button in the top bar switches between Night and Daylight.",
        "மேல் பட்டையில் உள்ள சூரியன் / நிலா பொத்தான் இரவு, பகல் நிறங்களுக்கு இடையே மாற்றும்.",
        [], [], None),
    "find_property": (
        "Open any timeline (“View timeline” on a building or a work order), then search a street, building or work order number there.",
        "ஏதாவது ஒரு வரலாற்றைத் திறந்து (கட்டடம் அல்லது பணி ஆணையில்), அங்கே தெரு, கட்டடம் அல்லது பணி ஆணை எண்ணைத் தேடுங்கள்.",
        ["On the phone: “Search a property” on the home screen."],
        ["போனில்: முகப்பில் “சொத்தைத் தேடு”."],
        None),
    "field_photo": (
        "At step 5, open the camera and take the photo at the place: only the app’s camera works, the time and place are saved with it.",
        "படி 5-இல் கேமராவைத் திறந்து அந்த இடத்திலேயே படம் எடுங்கள்: செயலியின் கேமரா மட்டுமே; நேரமும் இடமும் சேமிக்கப்படும்.",
        ["Not happy with it? Press Retake."], ["சரியில்லையா? மீண்டும் எடுங்கள்."], None),
    "field_not_found": (
        "At step 2, tap “Can’t find it” and say why in a few words: the office sees your answer.",
        "படி 2-இல் “கிடைக்கவில்லை” என்று தட்டி, காரணத்தைச் சில வார்த்தைகளில் சொல்லுங்கள்: அலுவலகம் பார்க்கும்.",
        [], [], None),
    "field_offline": (
        "Send it anyway: your answer waits on the phone and goes by itself when the signal is back.",
        "எப்படியும் அனுப்புங்கள்: உங்கள் பதில் போனில் காத்திருந்து, சிக்னல் வந்ததும் தானாகச் செல்லும்.",
        [], [], None),
}


def not_sure_try(ctx):
    """D92: the one suggestion after "I'm not sure about that" (the role's and page's most likely how-to)"""
    lang, role = ctx.lang, ctx.p.role
    if role == "field":
        return T(lang, "How do I submit?", "எப்படி அனுப்புவது?")
    if ctx.page == "workorders":
        return T(lang, "How do I assign an officer?", "அலுவலரை எப்படி ஒதுக்குவது?") if role == "zonal" else \
            T(lang, "How do I create a work order?", "பணி ஆணையை எப்படி உருவாக்குவது?")
    if ctx.page == "explore":
        return T(lang, "How do I see the building names?", "கட்டடப் பெயர்களை எப்படிப் பார்ப்பது?")
    return T(lang, "What does this page show?", "இந்தப் பக்கம் என்ன காட்டுகிறது?")


def how_to(ctx, topic=None, **_):
    """D92: a specific how-to answer (or "I'm not sure about that. Try: …")"""
    lang = ctx.lang
    h = HOWTO.get(topic or "")
    if not h:
        sug = not_sure_try(ctx)
        return out({"type": "notice", "tone": "info",
                    "text": T(lang, f"I’m not sure about that. Try: “{sug}”", f"அது எனக்குத் தெரியவில்லை. இதை முயலுங்கள்: “{sug}”")},
                   {"answer": "not sure", "try": sug})
    en, ta, en_steps, ta_steps, guide_topic = h
    steps = ta_steps if lang == "ta" else en_steps
    return out({"type": "howto", "topic": topic, "text": T(lang, en, ta), "steps": steps, "guide": guide_topic},
               {"topic": topic, "answer": en, "steps": en_steps})


# ------------------------------------------------------------------------------------------------ FIELD
STEP_HELP = {
    1: ("Look for this building", "Compare the street photo with what you see: the sign, the gate, the floors. The arrow points to the building.",
        "இந்தக் கட்டடத்தைத் தேடுங்கள்", "தெருப் புகைப்படத்தை நேரில் பார்ப்பதுடன் ஒப்பிடுங்கள்: பலகை, வாசல், மாடிகள்."),
    2: ("Is this the building?", "Tap “This is the building” when it matches. “Can’t find it” asks you why in a few words.",
        "இதுவா அந்தக் கட்டடம்?", "பொருந்தினால் “இதுதான் கட்டடம்” என்று தட்டுங்கள். கிடைக்கவில்லை என்றால் காரணம் சொல்லுங்கள்."),
    3: ("How many floors?", "Count from the street, the ground floor too. Use − and + if the system’s number is wrong.",
        "எத்தனை மாடிகள்?", "தெருவிலிருந்து எண்ணுங்கள், தரைத்தளமும் சேர்த்து. தவறு என்றால் − அல்லது + தட்டுங்கள்."),
    4: ("What is it used for?", "Shop, House, Mixed (shop below, home above) or Other.",
        "எதற்குப் பயன்படுகிறது?", "கடை, வீடு, கலப்பு (கீழே கடை, மேலே வீடு) அல்லது மற்றவை."),
    5: ("Photo", "Open the camera and take the photo at the place. Only the app’s camera works: the time and place are saved with it.",
        "புகைப்படம்", "கேமராவைத் திறந்து அந்த இடத்திலேயே படம் எடுங்கள். நேரமும் இடமும் சேமிக்கப்படும்."),
    6: ("Anything to add? Send", "Add a short note if needed, then Send. Send works within the set distance of the building’s front. No signal? It waits on the phone and goes by itself.",
        "ஏதாவது சேர்க்க? அனுப்பு", "தேவைப்பட்டால் குறிப்பு எழுதி அனுப்புங்கள். சிக்னல் இல்லையா? தொலைபேசியில் காத்திருந்து தானாகச் செல்லும்."),
}


def explain_step(ctx, step=None, **_):
    lang = ctx.lang
    n = None
    if isinstance(step, int) or (isinstance(step, str) and step.isdigit()):
        n = int(step)
    else:
        s = str(step or "").lower()
        for k, v in STEP_HELP.items():
            if any(w in s for w in v[0].lower().split() if len(w) > 3):
                n = k
                break
    if n not in STEP_HELP:
        return out({"type": "steps", "steps": [{"n": k, "title": T(lang, v[0], v[2])} for k, v in STEP_HELP.items()]},
                   {"steps": [v[0] for v in STEP_HELP.values()]})
    v = STEP_HELP[n]
    return out({"type": "step", "n": n, "of": len(STEP_HELP), "title": T(lang, v[0], v[2]), "text": T(lang, v[1], v[3])},
               {"step": n, "title": v[0], "text": v[1]})


def next_job(ctx, summary=False, **_):
    lang = ctx.lang
    rows = [w for w in ctx.inner.get("/workorders", page_size=200).get("rows") or [] if w["status"] == "assigned"]
    if not rows:
        return out({"type": "notice", "tone": "empty", "text": T(lang, "Nothing to visit. New jobs appear when your zonal office sends them.",
                                                                 "பார்வையிட எதுவும் இல்லை. புதிய வேலைகள் வந்ததும் இங்கே தெரியும்.")}, {"jobs": 0})
    order = {wid: i for i, wid in enumerate(ctx.field_route)}
    rows.sort(key=lambda w: (order.get(w["id"], 999), not w.get("overdue"), w.get("due_date") or "9999"))
    w = rows[0]
    late = sum(1 for x in rows if x.get("overdue"))
    soon = sum(1 for x in rows if (x.get("due") or {}).get("state") == "due_soon")
    nav = f"https://www.google.com/maps/dir/?api=1&destination={w['lat']},{w['lon']}" if w.get("lat") is not None else None
    card = {"type": "job", "wo": w["id"], "street": w.get("street"), "title": w.get("title"), "due_label": (w.get("due") or {}).get("label"),
            "due_state": (w.get("due") or {}).get("state"), "nav": nav, "jobs": len(rows), "late": late, "soon": soon,
            "from_route": w["id"] in order,
            "why": {"source": T(lang, "Your jobs list (Today route order when it is on screen; else late first, then by due date).",
                                "உங்கள் வேலைப் பட்டியல் (இன்றைய வழி வரிசை; இல்லையெனில் தாமதம் முதலில்)."), "rule": None}}
    return out(card, {"jobs": len(rows), "late": late, "due_soon": soon, "next": {"street": q(w.get("street")), "title": q(w.get("title")),
                                                                                  "due": (w.get("due") or {}).get("label")}})


def open_job(ctx, street=None, **_):
    lang = ctx.lang
    rows = [w for w in ctx.inner.get("/workorders", page_size=200).get("rows") or [] if w["status"] == "assigned"]
    hit = [w for w in rows if street and street_match(street, w.get("street"))] or rows[:1]
    if not hit:
        raise ToolError(T(lang, "You have no job to open.", "திறக்க வேலை இல்லை."))
    w = hit[0]
    return out({"type": "job", "wo": w["id"], "street": w.get("street"), "title": w.get("title"), "due_label": (w.get("due") or {}).get("label"),
                "due_state": (w.get("due") or {}).get("state"), "nav": None, "opened": True},
               {"opened": q(w.get("street"))}, client={"field_open": w["id"]})


# ------------------------------------------------------------------------------------------------ ACTIONS (pending first)
def _them(ctx, kinds=("places",)):
    r = (ctx.state or {}).get("last_result")
    if not r or r.get("type") not in kinds or not r.get("items"):
        raise ToolError(T(ctx.lang, "Ask for a list first (for example “shops not in register”), then say what to do with them.",
                          "முதலில் ஒரு பட்டியலைக் கேளுங்கள் (எ.கா. “பதிவேட்டில் இல்லாத கடைகள்”), பிறகு என்ன செய்ய வேண்டும் என்று சொல்லுங்கள்."))
    return r


def create_work_orders(ctx, zone=None, due_in_days=None, **_):
    """D91: work orders for the places of the last answer, routed by the app's own rule (POST /workorders/bulk): each
    finding goes to the zone of ITS OWN ward and, where exactly one field officer covers that ward for the department,
    straight to that officer; border / unknown-ward findings wait for the zonal office. A zone the person names wins
    (Head office may send anywhere); "Ward 29" or a street is never a zone. "Which zone?" only when a finding has no ward
    and its area has no zone either."""
    lang = ctx.lang
    if ctx.p.role not in ("head", "zonal"):
        raise ToolError(T(lang, "Only Head office and zonal offices create work orders.", "பணி ஆணைகளைத் தலைமை மற்றும் மண்டல அலுவலகங்களே உருவாக்கும்."),
                        next=[T(lang, "Next job", "அடுத்த வேலை")])
    r = _them(ctx)
    zone, _ = clean_zone(zone)
    items = [i for i in r["items"] if i["kind"] in ("building", "asset", "dark_stretch")]
    capped = len(items) > MAX_ITEMS
    items = items[:MAX_ITEMS]
    zid, zname = None, None
    if zone:
        if ctx.p.role == "zonal":
            want = re.sub(r"(?i)\bzone\b", "", zone).strip().lower()
            if not (ctx.p.zone_name or "").lower().startswith(want):
                raise ToolError(T(lang, f"You can only create work orders in {ctx.p.zone_name} zone. Head office sends work to other zones.",
                                  f"{ctx.p.zone_name} மண்டலத்தில் மட்டுமே பணி ஆணை உருவாக்கலாம்."),
                                next=[T(lang, "Make work orders for these", "இவற்றுக்குப் பணி ஆணை உருவாக்கு")])
        else:
            zid, zname = resolve_zone(ctx.inner, zone)
    due = None
    if due_in_days:
        due = (today_ist() + timedelta(days=max(1, min(int(due_in_days), 90)))).isoformat()
    by_area = {}
    for i in items:
        by_area.setdefault(i["area"], []).append({"object_type": i["kind"], "object_id": i["id"]})

    def preview(zone_id):
        acc = {"will": 0, "dup": 0, "other": 0, "nothing": 0, "zones": {}, "depts": {}, "auto": 0, "wait": 0, "border": 0, "first": []}
        for area, objs in by_area.items():
            body = {"area": area, "items": objs, "preview": True, **({"zone_id": zone_id} if zone_id else {}), **({"due_date": due} if due else {})}
            pv = ctx.inner.post("/workorders/bulk", body)
            acc["will"] += pv.get("will_create", 0)
            acc["dup"] += pv.get("skipped_duplicates", 0)
            acc["other"] += pv.get("skipped_other_zone", 0)
            acc["nothing"] += pv.get("skipped_nothing", 0)
            acc["auto"] += pv.get("auto_assigned", 0)
            acc["wait"] += pv.get("needs_person", 0)
            acc["border"] += pv.get("confirm_ward", 0)
            for z in pv.get("by_zone") or []:
                acc["zones"][z["name"]] = acc["zones"].get(z["name"], 0) + z["n"]
            for d in pv.get("by_department") or []:
                acc["depts"][d["name"]] = (acc["depts"].get(d["name"], (0, d["due_date"]))[0] + d["n"], d["due_date"])
            acc["first"] += (pv.get("items") or [])[:3]
        return acc

    pv = preview(zid)
    if not pv["will"]:
        if pv["dup"]:
            n_dup = pv["dup"]
            why = T(lang, "Nothing to create: it already has an open work order." if n_dup == 1
                    else f"Nothing to create: all {n_dup} already have an open work order.",
                    f"உருவாக்க எதுவும் இல்லை: {pv['dup']} க்கு ஏற்கெனவே பணி ஆணை உள்ளது.")
        elif pv["other"]:
            why = T(lang, f"Nothing to create here: {'it lies' if pv['other'] == 1 else 'they lie'} in another zone’s wards — that zone’s office or Head office makes {'its' if pv['other'] == 1 else 'their'} work orders.",
                    "இவை வேறு மண்டல வார்டுகளில் உள்ளன — அந்த மண்டலம் அல்லது தலைமை அலுவலகம் உருவாக்கும்.")
        else:
            why = T(lang, "Nothing to create for these: there is no finding to act on.", "இவற்றுக்கு உருவாக்க எதுவும் இல்லை.")
        return out({"type": "notice", "tone": "info", "text": why}, {"will_create": 0, "already_open": pv["dup"], "other_zone": pv["other"]})
    unassigned = pv["zones"].get("Unassigned", 0)
    if unassigned and not zid and ctx.p.role == "head":
        zones = [z["name"] for z in (ctx.inner.get("/workorders/meta").get("zones") or []) if z["name"] != "Unassigned"]
        raise ToolError(T(lang, f"{unassigned} of these {'has' if unassigned == 1 else 'have'} no ward, so the app can’t route {'it' if unassigned == 1 else 'them'}. Which zone?",
                          f"இவற்றில் {unassigned} க்கு வார்டு இல்லை. எந்த மண்டலம்?"),
                        next=[T(lang, f"Send them to {z} zone", f"அவற்றை {z} மண்டலத்துக்கு அனுப்பு") for z in zones[:2]])
    depts = pv["depts"]
    dd = sorted({v[1] for v in depts.values()})
    if not due_in_days and len(dd) == 1:
        due_in_days = (date.fromisoformat(dd[0]) - today_ist()).days
    due_txt = (T(lang, f"due in {due_in_days} days", f"{due_in_days} நாளில்") if due_in_days
               else T(lang, "due date by department", "துறைப்படி கடைசி நாள்"))
    will = pv["will"]
    zl = " · ".join(f"{k} {v}" for k, v in sorted(pv["zones"].items(), key=lambda kv: -kv[1]))
    title = T(lang, f"Create {will} work order{'s' if will != 1 else ''} · {', '.join(depts)} · {due_txt}",
              f"{will} பணி ஆணைகள் உருவாக்கு · {', '.join(depts)} · {due_txt}")
    lines = []
    if zid:
        natural = preview(None)["zones"] if ctx.p.role == "head" else {}
        elsewhere = sum(v for k, v in natural.items() if k not in (zname, "Unassigned"))
        lines.append(T(lang, f"All go to the {zname} zone office (you chose it)" + (f"; {elsewhere} of them lie in another zone’s wards" if elsewhere else ""),
                       f"அனைத்தும் {zname} மண்டல அலுவலகத்துக்கு" + (f"; {elsewhere} வேறு மண்டல வார்டுகளில் உள்ளன" if elsewhere else "")))
    elif ctx.p.role == "head":
        lines.append(T(lang, f"Each goes to the zone office of its own ward: {zl}", f"ஒவ்வொன்றும் அதன் வார்டின் மண்டல அலுவலகத்துக்கு: {zl}"))
    else:
        lines.append(T(lang, f"All in {ctx.p.zone_name} zone", f"அனைத்தும் {ctx.p.zone_name} மண்டலம்"))
    if pv["auto"]:
        lines.append(T(lang, f"{pv['auto']} go{'es' if pv['auto'] == 1 else ''} straight to the field officer who covers that ward (the ward rule)",
                       f"{pv['auto']} நேரடியாக அந்த வார்டின் கள அலுவலருக்கு (வார்டு விதி)"))
    if pv["wait"]:
        why_wait = T(lang, " (ward border or nobody covers the ward)", " (வார்டு எல்லை / யாரும் இல்லை)") if pv["border"] or pv["wait"] else ""
        lines.append(T(lang, f"{pv['wait']} wait{'s' if pv['wait'] == 1 else ''} for the zonal office to choose a person" + why_wait,
                       f"{pv['wait']} மண்டல அலுவலகம் நபரைத் தேர்ந்தெடுக்கக் காத்திருக்கும்" + why_wait))
    if ctx.p.role == "head":
        lines.append(T(lang, "Only the zonal office assigns or changes the field officer.", "கள அலுவலரை மண்டல அலுவலகமே ஒதுக்கும் / மாற்றும்."))
    if pv["dup"]:
        lines.append(T(lang, f"{pv['dup']} skipped: already {'has' if pv['dup'] == 1 else 'have'} an open work order", f"{pv['dup']} தவிர்க்கப்பட்டன: ஏற்கெனவே பணி ஆணை உள்ளது"))
    if pv["other"]:
        lines.append(T(lang, f"{pv['other']} skipped: in another zone’s wards", f"{pv['other']} தவிர்க்கப்பட்டன: வேறு மண்டலம்"))
    if pv["nothing"]:
        lines.append(T(lang, f"{pv['nothing']} skipped: nothing to act on", f"{pv['nothing']} தவிர்க்கப்பட்டன"))
    if capped:
        lines.append(T(lang, f"Only the first {MAX_ITEMS} of {len(r['items'])} (the most one action may do)", f"முதல் {MAX_ITEMS} மட்டும்"))
    final = T(lang, "Work orders aren’t deleted: if one was a mistake, close it from Orders.",
              "பணி ஆணைகள் நீக்கப்படாது: தவறு என்றால் ஆணைகள் பக்கத்தில் மூடுங்கள்.")
    pending = {"tool": "create_work_orders", "title": title, "lines": lines, "by_area": by_area, "zone_id": zid, "due": due,
               "count": will, "undo": False}
    return out({"type": "confirm", "title": title, "lines": lines, "final": final,
                "preview": [{"title": x.get("title"), "street": x.get("street"), "who": x.get("assigned_to") or x.get("zone")} for x in pv["first"][:3]]},
               {"would_create": will, "zones": pv["zones"], "auto_assigned": pv["auto"], "wait_for_person": pv["wait"],
                "already_open": pv["dup"]}, pending=pending)


def _order_row(ctx, t):
    return t.get("row") or ctx.inner.get(f"/workorders/{t['id']}")


def assign_officer(ctx, officer=None, order=None, **_):
    lang = ctx.lang
    if ctx.p.role == "head":
        raise ToolError(T(lang, "Only the zonal office assigns a field officer. Head office sends the work order to a zone.",
                          "கள அலுவலரை மண்டல அலுவலகமே ஒதுக்கும். தலைமை அலுவலகம் மண்டலத்துக்கு அனுப்பும்."))
    if ctx.p.role == "field":
        raise ToolError(T(lang, "Your zonal office assigns the jobs.", "வேலைகளை உங்கள் மண்டல அலுவலகம் ஒதுக்கும்."), next=[T(lang, "Next job", "அடுத்த வேலை")])
    if not officer:
        raise ToolError(T(lang, "Say who to assign, e.g. “assign this to Ravi”.", "யாருக்கு என்று சொல்லுங்கள், எ.கா. “இதை ரவிக்குக் கொடு”."))
    t = _target(ctx, order)
    if t["kind"] != "work_order":
        rows = ctx.inner.get("/workorders", object_id=t["id"], page_size=5).get("rows") or []
        open_ = [w for w in rows if w["status"] not in ("closed", "no_issue")]
        if not open_:
            raise ToolError(T(lang, "This has no open work order yet. Ask “create a work order for this” first.",
                              "இதற்கு இன்னும் பணி ஆணை இல்லை. முதலில் உருவாக்கச் சொல்லுங்கள்."))
        t = {"kind": "work_order", "id": open_[0]["id"], "row": open_[0]}
    w = _order_row(ctx, t)
    if "assign" not in (ctx.inner.get(f"/workorders/{w['id']}").get("next") or []):
        raise ToolError(f"{w['number']} is {w['status_label'].lower()}: it can’t be assigned now.")
    people = ctx.inner.get("/org/assignees", zone=w["zone_id"], department=w["department"]).get("users") or []
    hit = [u for u in people if _name_match(officer, u["name"]) or _name_match(officer, u.get("username") or "")]
    if not hit:
        names = ", ".join(u["name"] for u in people) or T(lang, "nobody yet", "யாரும் இல்லை")
        raise ToolError(f"No field officer called {officer!r} in {w['zone_name']} zone · {w['department_name']}. You can assign: {names}.")
    if len(hit) > 1:
        raise ToolError("More than one person matches: " + ", ".join(u["name"] for u in hit) + ". Say the full name.")
    u = hit[0]
    prev = (w.get("assigned_to") or {}).get("id")
    if prev == u["id"]:
        raise ToolError(f"{w['number']} is already with {u['name']}.")
    title = T(lang, f"Assign {w['number']} ({w.get('street') or ''}) → {u['name']}", f"{w['number']} ({w.get('street') or ''}) → {u['name']} க்கு ஒதுக்கு")
    lines = [T(lang, f"Now with: {(w.get('assigned_to') or {}).get('name') or 'the zone office'}", f"இப்போது: {(w.get('assigned_to') or {}).get('name') or 'மண்டல அலுவலகம்'}"),
             T(lang, f"{u['name']} gets a notification", f"{u['name']} க்கு அறிவிப்பு செல்லும்")]
    pending = {"tool": "assign_officer", "title": title, "lines": lines, "wid": w["id"], "user_id": u["id"], "prev": prev,
               "number": w["number"], "name": u["name"], "undo": True}
    return out({"type": "confirm", "title": title, "lines": lines}, {"order": w["number"], "to": q(u["name"])}, pending=pending)


def send_to_zone(ctx, zone=None, order=None, **_):
    lang = ctx.lang
    if ctx.p.role != "head":
        raise ToolError(T(lang, "Only Head office sends a work order to a zone." + (" You assign it to one of your field officers." if ctx.p.role == "zonal" else ""),
                          "பணி ஆணையை மண்டலத்துக்குத் தலைமை அலுவலகமே அனுப்பும்."))
    zone, zward = clean_zone(zone)
    if not zone:
        raise ToolError(T(lang, "Which zone? A ward or a street isn’t a zone (North, South, East, West, Central).",
                          "எந்த மண்டலம்? வார்டு அல்லது தெரு மண்டலம் அல்ல."))
    t = _target(ctx, order)
    if t["kind"] != "work_order":
        raise ToolError(T(lang, "Open the work order first, or say its number.", "முதலில் பணி ஆணையைத் திறக்கவும் அல்லது அதன் எண்ணைச் சொல்லவும்."))
    w = _order_row(ctx, t)
    zid, zname = resolve_zone(ctx.inner, zone)
    title = T(lang, f"Send {w['number']} → {zname} zone office", f"{w['number']} → {zname} மண்டல அலுவலகம்")
    lines = [T(lang, f"Now with: {w.get('zone_name')} zone", f"இப்போது: {w.get('zone_name')} மண்டலம்")]
    undoable = w["status"] in ("zone", "assigned")
    lines.append(T(lang, "In the new zone the ward rule picks the field officer again" + (f" ({w['assigned_to']['name']} is cleared)" if w.get("assigned_to") else ""),
                   "புதிய மண்டலத்தில் வார்டு விதி மீண்டும் கள அலுவலரைத் தேர்ந்தெடுக்கும்"))
    pending = {"tool": "send_to_zone", "title": title, "lines": lines, "wid": w["id"], "zone_id": zid,
               "prev_zone": w["zone_id"] if undoable else None, "prev_zone_name": w.get("zone_name"), "number": w["number"], "undo": undoable}
    final = None if undoable else T(lang, "It can’t be undone here: send it to another zone from Orders if needed.",
                                    "இதை இங்கே திரும்பப் பெற முடியாது: தேவைப்பட்டால் ஆணைகள் பக்கத்தில் வேறு மண்டலத்துக்கு அனுப்புங்கள்.")
    return out({"type": "confirm", "title": title, "lines": lines, **({"final": final} if final else {})}, {"order": w["number"], "zone": zname}, pending=pending)


def change_due_date(ctx, order=None, days=None, date_=None, which=None, **kw):
    lang = ctx.lang
    date_ = date_ or kw.get("date")
    if ctx.p.role not in ("head", "zonal"):
        raise ToolError("Only Head office and zonal offices change due dates.")
    if which == "them":
        r = _them(ctx, ("orders",))
        rows = [{"id": i["id"], "number": i["number"], "due_date": i.get("due_date")} for i in r["items"]][:MAX_ITEMS]
    else:
        t = _target(ctx, order)
        if t["kind"] != "work_order":
            raise ToolError(T(lang, "Open the work order first, or say its number.", "முதலில் பணி ஆணையைத் திறக்கவும்."))
        w = _order_row(ctx, t)
        rows = [{"id": w["id"], "number": w["number"], "due_date": w.get("due_date")}]
    plan = []
    for w in rows:
        if date_:
            try:
                new = date.fromisoformat(str(date_)[:10])
            except ValueError:
                raise ToolError("Give the date as YYYY-MM-DD, or a number of days.") from None
        elif days:
            base = date.fromisoformat(w["due_date"]) if w.get("due_date") else today_ist()
            new = base + timedelta(days=int(days))
        else:
            raise ToolError(T(lang, "Say the new date, or how many days to add.", "புதிய தேதியை அல்லது எத்தனை நாள் சேர்க்க வேண்டும் என்று சொல்லுங்கள்."))
        plan.append({"wid": w["id"], "number": w["number"], "old": w.get("due_date"), "new": new.isoformat()})
    title = (T(lang, f"Change the due date of {plan[0]['number']}: {plan[0]['old']} → {plan[0]['new']}", f"{plan[0]['number']} கடைசி நாள்: {plan[0]['old']} → {plan[0]['new']}")
             if len(plan) == 1 else T(lang, f"Change the due date of {len(plan)} work orders", f"{len(plan)} பணி ஆணைகளின் கடைசி நாளை மாற்று"))
    lines = [f"{p['number']}: {p['old']} → {p['new']}" for p in plan[:4]] + ([f"… +{len(plan) - 4}"] if len(plan) > 4 else [])
    pending = {"tool": "change_due_date", "title": title, "lines": lines, "plan": plan, "undo": True}
    return out({"type": "confirm", "title": title, "lines": lines}, {"orders": len(plan)}, pending=pending)


def prepare_owner_message(ctx, order=None, **_):
    lang = ctx.lang
    t = _target(ctx, order)
    if t["kind"] == "building":
        rows = ctx.inner.get("/workorders", object_id=t["id"], page_size=5).get("rows") or []
        open_ = [w for w in rows if w["status"] not in ("closed", "no_issue")]
        if not open_:
            raise ToolError(T(lang, "This building has no open work order: create one first.", "இந்தக் கட்டடத்துக்குப் பணி ஆணை இல்லை."))
        t = {"kind": "work_order", "id": open_[0]["id"], "row": open_[0]}
    if t["kind"] != "work_order":
        raise ToolError(T(lang, "Open a building work order first.", "முதலில் கட்டடப் பணி ஆணையைத் திறக்கவும்."))
    w = ctx.inner.get(f"/workorders/{t['id']}")
    if w["object_type"] != "building":
        raise ToolError("The owner link is for buildings only.")
    o = w.get("owner") or {}
    title = T(lang, f"Make an owner link for {w['number']} ({w.get('street') or ''}) and open the message",
              f"{w['number']} க்கு உரிமையாளர் இணைப்பை உருவாக்கி செய்தியைத் திற")
    lines = [T(lang, "A link the owner opens on their phone, valid 15 days. You send it (WhatsApp or copy).",
               "உரிமையாளர் தொலைபேசியில் திறக்கும் இணைப்பு, 15 நாள். நீங்களே அனுப்புங்கள்.")]
    if o.get("active"):
        lines.append(T(lang, "The link sent earlier is cancelled.", "முன்பு அனுப்பிய இணைப்பு ரத்தாகும்."))
    pending = {"tool": "prepare_owner_message", "title": title, "lines": lines, "wid": w["id"], "number": w["number"], "undo": True}
    return out({"type": "confirm", "title": title, "lines": lines}, {"order": w["number"]}, pending=pending)


def decide_request(ctx, request=None, decision="approve", note=None, **_):
    lang = ctx.lang
    if ctx.p.role != "head":
        raise ToolError(T(lang, "Only Head office can approve or decline analysis requests. Want to see which of yours are waiting?",
                          "தலைமை அலுவலகம் மட்டுமே ஒப்புதல் அளிக்கும். உங்கள் கோரிக்கைகளில் எவை காத்திருக்கின்றன என்று பார்க்கவா?"),
                        next=[T(lang, "Show my analysis requests", "என் ஆய்வுக் கோரிக்கைகளைக் காட்டு")] if ctx.p.role == "zonal" else [])
    rows = ctx.inner.get("/requests").get("rows") or []
    waiting = [r for r in rows if r["status"] == "requested"]
    hit = None
    if request:
        s = str(request).upper().replace(" ", "")
        d = re.findall(r"\d+", s)
        hit = next((r for r in rows if r["number"] == s or (d and r["id"] == int(d[-1]))), None) or next(
            (r for r in rows if street_match(str(request), r["street"])), None)
    elif len(waiting) == 1:
        hit = waiting[0]
    if not hit:
        raise ToolError(("Which request? Waiting: " + ", ".join(f"{r['number']} ({r['street']})" for r in waiting[:5])) if waiting
                        else T(lang, "No analysis request is waiting.", "காத்திருக்கும் கோரிக்கை இல்லை."))
    if hit["status"] != "requested":
        raise ToolError(f"{hit['number']} is already {hit['status_label'].lower()}.")
    d = "decline" if str(decision).lower().startswith(("dec", "rej", "no")) else "approve"
    title = T(lang, f"{'Approve' if d == 'approve' else 'Decline'} {hit['number']}: {hit['street']} ({hit.get('zone_name')} zone)",
              f"{hit['number']} {'ஒப்புதல்' if d == 'approve' else 'மறு'}: {hit['street']}")
    lines = [T(lang, "Approving starts nothing: Start it on the map, where the cost is shown first." if d == "approve" else "The zonal office sees the decision.",
               "ஒப்புதல் எதையும் தொடங்காது: வரைபடத்தில் செலவு முதலில் காட்டப்படும்." if d == "approve" else "மண்டல அலுவலகம் முடிவைப் பார்க்கும்.")]
    if note:
        lines.append(T(lang, f"Note: {note[:120]}", f"குறிப்பு: {note[:120]}"))
    pending = {"tool": "decide_request", "title": title, "lines": lines, "rid": hit["id"], "decision": d, "note": (note or "")[:500] or None,
               "number": hit["number"], "undo": False}
    return out({"type": "confirm", "title": title, "lines": lines}, {"request": hit["number"], "decision": d}, pending=pending)


def request_analysis(ctx, wards=None, street=None, **_):
    lang = ctx.lang
    if ctx.p.role != "zonal":
        if ctx.p.role == "head":
            return out({"type": "notice", "tone": "info", "text": T(lang, "Head office starts analyses from the map: Analyse, pick, see the cost, Start.",
                                                                    "தலைமை அலுவலகம் வரைபடத்தில் ஆய்வைத் தொடங்குகிறது.")}, {}, client={"analyse": {"wards": wards or []}})
        raise ToolError("Field staff don’t request analyses.")
    ws = [int(w) for w in (wards or []) if str(w).isdigit()]
    return out({"type": "notice", "tone": "info", "text": T(lang, "I opened Request analysis on the map: pick the street (or type the wards), check coverage and cost, then Send request.",
                                                            "வரைபடத்தில் ஆய்வுக் கோரிக்கையைத் திறந்தேன்: தெருவைத் தேர்ந்தெடுத்து, செலவைப் பார்த்து, அனுப்புங்கள்.")},
               {"opened": "the map's Request analysis flow", "wards": ws}, client={"analyse": {"wards": ws, "street": street}})


def remind_officers(ctx, which="overdue", **_):
    lang = ctx.lang
    if ctx.p.role not in ("head", "zonal"):
        raise ToolError("Only Head office and zonal offices send reminders.")
    if which == "them":
        r = _them(ctx, ("orders",))
        ids = [i["id"] for i in r["items"]]
    else:
        ids = [w["id"] for w in ctx.inner.get("/workorders", overdue=True, page_size=200).get("rows") or []]
    ids = ids[:MAX_ITEMS]
    if not ids:
        return out({"type": "notice", "tone": "empty", "text": T(lang, "No overdue work orders: nobody to remind.", "தாமதப் பணி இல்லை: நினைவூட்ட யாரும் இல்லை.")}, {"orders": 0})
    pv = ctx.inner.post("/workorders/remind", {"ids": ids, "preview": True})
    people, n = pv.get("people", 0), pv.get("orders", 0)
    title = T(lang, f"Send a reminder to {people} {'person' if people == 1 else 'people'} about {n} overdue work order{'s' if n != 1 else ''}",
              f"{n} தாமதப் பணி ஆணைகள் பற்றி {people} பேருக்கு நினைவூட்டல் அனுப்பு")
    lines = [", ".join(pv.get("names") or [])[:200]] if pv.get("names") else []
    if pv.get("already_today"):
        lines.append(T(lang, f"{pv['already_today']} already reminded today (skipped)", f"{pv['already_today']} இன்று ஏற்கெனவே நினைவூட்டப்பட்டன"))
    if not n:
        return out({"type": "notice", "tone": "info", "text": T(lang, "They were all reminded today already.", "இன்று ஏற்கெனவே நினைவூட்டப்பட்டது.")}, {"orders": 0})
    pending = {"tool": "remind_officers", "title": title, "lines": lines, "ids": ids, "undo": False}
    return out({"type": "confirm", "title": title, "lines": lines}, {"orders": n, "people": people}, pending=pending)


def mark_read(ctx, which="all", **_):
    lang = ctx.lang
    r = ctx.inner.get("/notifications", limit=100)
    unread = [n["id"] for n in r.get("items") or [] if not n["read"]]
    if not unread:
        return out({"type": "notice", "tone": "empty", "text": T(lang, "Everything is read already.", "எல்லாம் ஏற்கெனவே படிக்கப்பட்டது.")}, {"unread": 0})
    title = T(lang, f"Mark {r.get('unread', len(unread))} notification{'s' if len(unread) != 1 else ''} read", f"{r.get('unread', len(unread))} அறிவிப்புகளைப் படித்ததாகக் குறி")
    pending = {"tool": "mark_read", "title": title, "lines": [], "all": True, "undo": False}
    return out({"type": "confirm", "title": title, "lines": []}, {"unread": r.get("unread")}, pending=pending)


# ------------------------------------------------------------------------------------------------ execute / undo
def execute(request, p, pending, action_id, lang):
    """run a confirmed action through the same routes; (card, undo | None, client | None)"""
    inner = Inner(request, p, kind="act", action_id=action_id)
    try:
        t = pending["tool"]
        if t == "create_work_orders":
            created = []
            for area, objs in pending["by_area"].items():
                body = {"area": area, "items": objs, "preview": False, **({"zone_id": pending["zone_id"]} if pending.get("zone_id") else {}),
                        **({"due_date": pending["due"]} if pending.get("due") else {})}
                r = inner.post("/workorders/bulk", body)
                created += r.get("created") or []
            nums = [c["number"] for c in created]
            card = {"type": "done", "title": T(lang, f"Created {len(nums)} work order{'s' if len(nums) != 1 else ''}", f"{len(nums)} பணி ஆணைகள் உருவாக்கப்பட்டன"),
                    "lines": [f"{nums[0]} … {nums[-1]}" if len(nums) > 1 else (nums[0] if nums else "")],
                    "open": {"page": "workorders", "label": T(lang, "Open Orders", "ஆணைகளைத் திற")},
                    "note": T(lang, "Work orders are not deleted: close one from Orders if it was a mistake.", "பணி ஆணைகள் நீக்கப்படாது: தவறு என்றால் ஆணைகள் பக்கத்தில் மூடுங்கள்.")}
            return card, None, {"refresh": ["wo"]}
        if t == "assign_officer":
            inner.post(f"/workorders/{pending['wid']}/assign", {"user_id": pending["user_id"]})
            card = {"type": "done", "title": T(lang, f"{pending['number']} assigned to {pending['name']}", f"{pending['number']} → {pending['name']}"),
                    "lines": [], "open": {"page": "workorders", "section": str(pending["wid"]), "label": pending["number"]}}
            return card, {"tool": "assign_officer", "wid": pending["wid"], "user_id": pending.get("prev"), "number": pending["number"]}, {"refresh": ["wo"]}
        if t == "send_to_zone":
            inner.post(f"/workorders/{pending['wid']}/zone", {"zone_id": pending["zone_id"]})
            card = {"type": "done", "title": T(lang, f"{pending['number']} sent to the zone", f"{pending['number']} மண்டலத்துக்கு அனுப்பப்பட்டது"), "lines": [],
                    "open": {"page": "workorders", "section": str(pending["wid"]), "label": pending["number"]}}
            und = ({"tool": "send_to_zone", "wid": pending["wid"], "zone_id": pending["prev_zone"], "number": pending["number"],
                    "zone_name": pending.get("prev_zone_name")} if pending.get("prev_zone") else None)
            return card, und, {"refresh": ["wo"]}
        if t == "change_due_date":
            for x in pending["plan"]:
                inner.patch(f"/workorders/{x['wid']}", {"due_date": x["new"]})
            card = {"type": "done", "title": T(lang, f"Due date changed on {len(pending['plan'])} work order{'s' if len(pending['plan']) != 1 else ''}",
                                               f"{len(pending['plan'])} பணி ஆணைகளின் கடைசி நாள் மாற்றப்பட்டது"), "lines": pending["lines"][:3]}
            und = {"tool": "change_due_date", "plan": [{**x, "old": x["new"], "new": x["old"]} for x in pending["plan"] if x.get("old")]}
            return card, und if und["plan"] else None, {"refresh": ["wo"]}
        if t == "prepare_owner_message":
            r = inner.post(f"/workorders/{pending['wid']}/owner-link")
            card = {"type": "done", "title": T(lang, f"Owner link ready for {pending['number']}", f"{pending['number']} க்கு உரிமையாளர் இணைப்பு தயார்"),
                    "lines": [T(lang, "The message is open on the work order: Copy, or Open in WhatsApp.", "செய்தி பணி ஆணையில் திறந்துள்ளது: நகலெடு அல்லது WhatsApp.")]}
            client = {"owner_share": {"wid": pending["wid"], "url": r.get("url"), "compare": r.get("compare")},
                      "go": {"page": "workorders", "section": str(pending["wid"])}, "refresh": ["wo"]}
            return card, {"tool": "revoke_owner_link", "wid": pending["wid"], "number": pending["number"]}, client
        if t == "decide_request":
            inner.post(f"/requests/{pending['rid']}/decide", {"decision": pending["decision"], "note": pending.get("note")})
            card = {"type": "done", "title": T(lang, f"{pending['number']} {'approved' if pending['decision'] == 'approve' else 'declined'}",
                                               f"{pending['number']} {'ஒப்புதல் அளிக்கப்பட்டது' if pending['decision'] == 'approve' else 'மறுக்கப்பட்டது'}"),
                    "lines": [T(lang, "Start it on the map when you are ready: the cost is shown first.", "தயாரானதும் வரைபடத்தில் தொடங்குங்கள்.")] if pending["decision"] == "approve" else [],
                    "open": {"page": "requests", "label": T(lang, "Open Requests", "கோரிக்கைகளைத் திற")}}
            return card, None, {"refresh": ["requests"]}
        if t == "remind_officers":
            r = inner.post("/workorders/remind", {"ids": pending["ids"], "preview": False})
            card = {"type": "done", "title": T(lang, f"Reminders sent: {r.get('orders', 0)} work orders, {r.get('people', 0)} people",
                                               f"நினைவூட்டல்கள் அனுப்பப்பட்டன: {r.get('orders', 0)} ஆணைகள், {r.get('people', 0)} பேர்"),
                    "lines": [], "note": T(lang, "A reminder can’t be taken back.", "நினைவூட்டலைத் திரும்பப் பெற முடியாது.")}
            return card, None, {"refresh": ["wo", "notices"]}
        if t == "mark_read":
            r = inner.post("/notifications/read", {"all": True})
            card = {"type": "done", "title": T(lang, f"{r.get('marked', 0)} marked read", f"{r.get('marked', 0)} படித்ததாகக் குறிக்கப்பட்டன"), "lines": []}
            return card, None, {"refresh": ["notices"]}
        raise ToolError("Unknown action.")
    finally:
        inner.close()


def undo(request, p, u, action_id, lang):
    inner = Inner(request, p, kind="act", action_id=action_id)
    try:
        t = u["tool"]
        if t == "assign_officer":
            inner.post(f"/workorders/{u['wid']}/assign", {"user_id": u.get("user_id")})
            return {"type": "done", "title": T(lang, f"Undone: {u['number']} is back where it was", f"திரும்பப் பெறப்பட்டது: {u['number']}"), "lines": []}
        if t == "send_to_zone":
            inner.post(f"/workorders/{u['wid']}/zone", {"zone_id": u["zone_id"]})
            return {"type": "done", "title": T(lang, f"Undone: {u['number']} is back with {u.get('zone_name') or 'its'} zone", f"திரும்பப் பெறப்பட்டது: {u['number']}"),
                    "lines": [T(lang, "The ward rule picked its field officer again.", "வார்டு விதி மீண்டும் கள அலுவலரைத் தேர்ந்தெடுத்தது.")]}
        if t == "change_due_date":
            for x in u["plan"]:
                inner.patch(f"/workorders/{x['wid']}", {"due_date": x["new"]})
            return {"type": "done", "title": T(lang, "Undone: the old due dates are back", "திரும்பப் பெறப்பட்டது: பழைய தேதிகள்"), "lines": []}
        if t == "revoke_owner_link":
            inner.post(f"/workorders/{u['wid']}/owner-link/revoke")
            return {"type": "done", "title": T(lang, f"Undone: the owner link of {u['number']} is cancelled", f"திரும்பப் பெறப்பட்டது: {u['number']} இணைப்பு ரத்து"), "lines": []}
        raise ToolError("This can’t be undone.")
    finally:
        inner.close()


# ------------------------------------------------------------------------------------------------ the registry
READ = {"find_places": find_places, "list_work_orders": list_work_orders, "zone_stats": zone_stats, "today_summary": today_summary,
        "notifications": notifications, "property_timeline": property_timeline, "explain_this": explain_this,
        "owner_answers": owner_answers, "analysis_requests": analysis_requests, "analysis_jobs": analysis_jobs,
        "coverage_estimate": coverage_estimate, "guide": guide, "page_help": page_help, "how_to": how_to, "next_job": next_job,
        "open_job": open_job, "explain_step": explain_step}
ACT = {"create_work_orders": create_work_orders, "assign_officer": assign_officer, "send_to_zone": send_to_zone,
       "change_due_date": change_due_date, "prepare_owner_message": prepare_owner_message, "decide_request": decide_request,
       "request_analysis": request_analysis, "remind_officers": remind_officers, "mark_read": mark_read}
ALL = {**READ, **ACT}

# Every action tool is offered to every office role: a refusal then comes back as the plain reason of the tool or of the
# API route ("Head office sends a work order to a zone; …"), never as silence. Field staff get their own tools plus the
# office actions they might ask for (refused the same way).
_OFFICE_READ = ["find_places", "list_work_orders", "zone_stats", "today_summary", "notifications", "property_timeline", "explain_this",
                "owner_answers", "analysis_requests", "analysis_jobs", "coverage_estimate", "guide", "page_help", "how_to"]
ROLE_TOOLS = {
    "head": _OFFICE_READ + list(ACT),
    "zonal": _OFFICE_READ + list(ACT),
    "field": ["next_job", "open_job", "explain_step", "list_work_orders", "notifications", "property_timeline", "guide", "page_help", "how_to",
              "mark_read", "create_work_orders", "assign_officer", "change_due_date"],
}

S, I, B, A = {"type": "string"}, {"type": "integer"}, {"type": "boolean"}, {"type": "array", "items": {"type": "integer"}}


def _spec(name, desc, props=None, req=None):
    return {"toolSpec": {"name": name, "description": desc,
                         "inputSchema": {"json": {"type": "object", "properties": props or {}, **({"required": req} if req else {})}}}}


SPECS = {
    "find_places": _spec("find_places", "Find or COUNT buildings, poles, streetlights or possible dark stretches in the user's areas, with "
                         "filters ('how many buildings did we check' = kind buildings, register any). 'shops' = use 'shop'. Set register "
                         "only when the user mentions the register ('not in register', 'differs', 'matches'); else 'any'. A ward goes in "
                         "'ward', never in 'zone' or 'street'. Use it again with the same filters plus a street to narrow a previous answer.",
                         {"kind": {"type": "string", "enum": ["buildings", "poles", "streetlights", "dark_stretches"]},
                          "register": {"type": "string", "enum": ["not_in_register", "differs", "matches", "any"]},
                          "use": {"type": "string", "enum": ["shop", "house", "mixed", "institutional", "industrial"]},
                          "min_floors": I, "max_floors": I, "floors_measured": B, "street": S, "ward": I, "zone": S,
                          "confidence": {"type": "string", "enum": ["high", "medium", "low"]},
                          "area": {"type": "string", "description": "'current' (the map's area, default), 'all', or an area name"}}),
    "list_work_orders": _spec("list_work_orders", "List work orders the user may see: overdue, by status, zone, field officer, department, ward.",
                              {"overdue": B, "escalated": B, "needs_person": B, "status": {"type": "string", "enum": ["open", "zone", "assigned", "visited", "notice_drafted", "fixed", "closed", "no_issue"]},
                               "zone": S, "officer": S, "department": {"type": "string", "enum": ["revenue", "electrical", "town_planning"]}, "ward": I}),
    "zone_stats": _spec("zone_stats", "Zone scorecard: overdue work and % closed on time per zone ('most overdue zone').",
                        {"sort": {"type": "string", "enum": ["overdue", "on_time"]}}),
    "today_summary": _spec("today_summary", "Today's summary: what changed since the user's last visit (field visits, overdue, flagged, new mismatches, requests)."),
    "notifications": _spec("notifications", "The user's unread notifications.", {"unread_only": B}),
    "property_timeline": _spec("property_timeline", "History of the selected building / pole / work order (or a work order number).", {"order": S}),
    "explain_this": _spec("explain_this", "Explain the selected building, pole or work order: why it is flagged / its colour, with its evidence.", {"order": S}),
    "owner_answers": _spec("owner_answers", "Owners' answers to self-check links (confirmed / disputed) in the last N days.", {"days": I}),
    "analysis_requests": _spec("analysis_requests", "Analysis requests from zonal offices and their status.",
                               {"status": {"type": "string", "enum": ["requested", "approved", "declined", "done"]}}),
    "analysis_jobs": _spec("analysis_jobs", "Analyses (jobs) and their status."),
    "coverage_estimate": _spec("coverage_estimate", "Street View coverage and cost (Google, Amazon Nova, EC2) to analyse wards. Starts nothing.", {"wards": A}, ["wards"]),
    "guide": _spec("guide", "Show the user, step by step on the real screen, how to do a task.",
                   {"topic": {"type": "string", "enum": sorted({g for v in GUIDES.values() for g in v})}}, ["topic"]),
    "page_help": _spec("page_help", "ONLY for 'what does this page show' / 'what can I do here'. Never for a question asking for a "
                       "number or a list (how many, which, show, list): those need a data tool.",
                       {"page": {"type": "string", "enum": ["explore", "review", "workorders", "visits", "scorecard", "timeline", "requests", "settings", "audit", "trust", "hood", "jobs", "field"]}}),
    "how_to": _spec("how_to", "A 'how do I / how to …' question about using the app (see building names, photos, overdue work, a "
                    "street, a report, colours, history; field: photo, can't find the building, no signal). topic null = not sure.",
                    {"topic": {"type": "string", "enum": sorted(HOWTO)}}),
    "next_job": _spec("next_job", "Field officer: the next job to visit, with a navigation link."),
    "open_job": _spec("open_job", "Field officer: OPEN a job's visit steps on screen — only when the user explicitly asks to open or start "
                      "a visit (by street, else the next job). For 'next job' use next_job.", {"street": S}),
    "explain_step": _spec("explain_step", "Field officer: explain a step of the building visit (1 look, 2 is it the building, 3 floors, 4 use, 5 photo, 6 send).", {"step": I}),
    "create_work_orders": _spec("create_work_orders", "ACTION: create work orders for the places of the previous answer ('them'). Shows a confirm card; nothing is created until the user confirms.",
                                {"zone": S, "due_in_days": I}),
    "assign_officer": _spec("assign_officer", "ACTION (zonal office): assign the selected / named work order to a field officer by name. Confirm first.",
                            {"officer": S, "order": S}, ["officer"]),
    "send_to_zone": _spec("send_to_zone", "ACTION (Head office): send the selected / named work order to a zone office. Confirm first.", {"zone": S, "order": S}, ["zone"]),
    "change_due_date": _spec("change_due_date", "ACTION: change the due date of the selected / named work order, or of the work orders of the previous answer (which='them'). Confirm first.",
                             {"order": S, "days": I, "date": S, "which": {"type": "string", "enum": ["this", "them"]}}),
    "prepare_owner_message": _spec("prepare_owner_message", "ACTION: make the owner self-check link for the selected / named building work order and open the share message. Confirm first.", {"order": S}),
    "decide_request": _spec("decide_request", "ACTION (Head office): approve or decline an analysis request. Approving starts nothing. Confirm first.",
                            {"request": S, "decision": {"type": "string", "enum": ["approve", "decline"]}, "note": S}, ["decision"]),
    "request_analysis": _spec("request_analysis", "Open the map's analysis flow (zonal office: Request analysis) for a street or wards. Nothing is sent by this tool.",
                              {"wards": A, "street": S}),
    "remind_officers": _spec("remind_officers", "ACTION: send a reminder notification to whoever has each overdue work order (or the work orders of the previous answer). Confirm first.",
                             {"which": {"type": "string", "enum": ["overdue", "them"]}}),
    "mark_read": _spec("mark_read", "ACTION: mark all the user's notifications read. Confirm first."),
}


def refusal(role, name, lang):
    """D91: a clear, role-correct "no" for a tool the role doesn't have, with what it can do instead"""
    if role == "field":
        jobs = [T(lang, "Next job", "அடுத்த வேலை")]
        if name == "zone_stats":
            return T(lang, "The zone scorecard is for the zonal and Head offices. I can help with your jobs.",
                     "மண்டல மதிப்பெண் அலுவலகங்களுக்கு மட்டும். உங்கள் வேலைகளில் உதவுவேன்."), jobs
        if name in READ:
            return T(lang, "That’s for the offices. I can help with your jobs and visits.",
                     "அது அலுவலகங்களுக்கு. உங்கள் வேலைகள், பார்வைகளில் உதவுவேன்."), jobs
        return T(lang, "Your zonal office does that. I can help with your jobs and visits.",
                 "அதை உங்கள் மண்டல அலுவலகம் செய்யும். உங்கள் வேலைகளில் உதவுவேன்."), jobs
    return T(lang, "That isn’t something your role can do here.", "உங்கள் பொறுப்புக்கு இது இல்லை."), []


def specs_for(role):
    return [SPECS[n] for n in ROLE_TOOLS.get(role, [])]
