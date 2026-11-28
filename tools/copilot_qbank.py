r"""copilot_qbank.py — D91 / D92: the assistant's question bank (78 questions since D92: + Tanglish and how-to; about 50 before: English + Tamil, Head office / zonal office /
field, typos, follow-ups, off-topic, selections, actions and refusals), run against a running API, every numeric answer
compared with the number the app's own pages show (Map cards, Zones, Orders, Today, Requests).

    backend\.venv\Scripts\python tools\copilot_qbank.py                         (API on :8000, Nova if keys work)
    backend\.venv\Scripts\python tools\copilot_qbank.py --api http://127.0.0.1:8001 --label fallback
                                                                    (an API started with COPILOT_MODEL_OFF=1 = built-in answers)
    backend\.venv\Scripts\python tools\copilot_qbank.py --table before.json after.json [before_fb.json after_fb.json]

Every request carries the test-run marker (D70), so the conversations are marked is_test; nothing is confirmed, so no
work order is created (confirm cards are only checked). Tidy afterwards: `delete from copilot_chats where is_test`
(migration 034). Refuses unless backend/.env points at the test project. Results: JSON (--out), one line per question.
"""
import argparse
import json
import os
import re
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))

import requests  # noqa: E402

from app.audit import AddressKey  # noqa: E402
from app.settings import Settings, points_at_live  # noqa: E402

TEST_REF = "vasrdiqjlhksciwavbjw"
TA = re.compile(r"[஀-௿]")
HEAD, ZONAL, FIELD = "coimbatore.commissioner", "north.zonal", "north.field1"
MAP = {"page": "explore", "area": "ward29"}


def sel(kind, oid):
    return {**MAP, "selected": {"kind": kind, "area": "ward29", "id": oid}}


# (id, user, question, context, chain, expected). chain = a letter: questions with the same letter share one conversation.
# expected keys: tool (any of), not_tool, n (a reference key: that number must be the answer's), has (any of these words),
# hasnt (none of these), confirm (a confirm card), lang ('ta'), next (at least one next-step button), notools (no lookup)
BANK = [
    ("H01", HEAD, "How many buildings did we check in Ward 29", MAP, None, {"tool": "find_places", "n": "buildings", "has": ["770"]}),
    ("H02", HEAD, "How many possible dark stretches", MAP, None, {"tool": "find_places", "n": "gaps"}),
    ("H03", HEAD, "Shops not in register", MAP, "A", {"tool": "find_places", "n": "shops_nr", "no_next": True}),
    ("H04", HEAD, "how about eating chicken", MAP, "A", {"notools": True, "has": ["only help", "can only"]}),
    ("H05", HEAD, "only on Sakthi Main Road", MAP, "A", {"tool": "find_places", "n": "shops_sakthi"}),
    ("H06", HEAD, "send them to North zone", MAP, "A", {"confirm": "2 work orders", "has_card": ["North"]}),
    ("H07", HEAD, "How many streetlights are there?", MAP, None, {"tool": "find_places", "n": "streetlights"}),
    ("H08", HEAD, "how many poles with no lamp", MAP, None, {"tool": "find_places", "n": "poles"}),
    ("H09", HEAD, "Buildings that differ from the register", MAP, None, {"tool": "find_places", "n": "discrepancy"}),
    ("H10", HEAD, "how many buildings are not in the register", MAP, None, {"tool": "find_places", "n": "no_record"}),
    ("H11", HEAD, "shops with more than 2 floors", MAP, None, {"tool": "find_places", "n": "shops_3plus"}),
    ("H12", HEAD, "Which zone has the most overdue work?", MAP, None, {"tool": "zone_stats", "has": ["{top_zone}"], "n": "top_zone_overdue",
                                                                       "rx": r"{top_zone}[^.]*\b{top_zone_overdue}\b"}),
    ("H13", HEAD, "How many work orders are overdue?", MAP, None, {"tool": "list_work_orders", "n": "head_overdue"}),
    ("H14", HEAD, "Today’s summary", MAP, None, {"tool": "today_summary", "n": "today_overdue", "rx": r"\b{today_overdue}\b[^.,;:]*overdue"}),
    ("H15", HEAD, "Requests waiting for me", MAP, None, {"tool": "analysis_requests", "n": "requests_waiting"}),
    ("H16", HEAD, "What does this page show?", MAP, None, {"tool": "page_help"}),
    ("H17", HEAD, "How do I create a work order?", MAP, None, {"tool": "guide"}),
    ("H18", HEAD, "shops not in regster", MAP, None, {"tool": "find_places", "n": "shops_nr"}),
    ("H19", HEAD, "hw many dark streches", MAP, None, {"tool": "find_places", "n": "gaps"}),
    ("H20", HEAD, "பதிவேட்டில் இல்லாத கடைகள்", MAP, None, {"tool": "find_places", "n": "shops_nr", "lang": "ta"}),
    ("H21", HEAD, "எத்தனை தெருவிளக்குகள் உள்ளன?", MAP, None, {"tool": "find_places", "n": "streetlights", "lang": "ta"}),
    ("H22", HEAD, "அதிக தாமதமான மண்டலம்", MAP, None, {"tool": "zone_stats", "lang": "ta"}),
    ("H23", HEAD, "Shops not in register", MAP, "B", {"tool": "find_places", "n": "shops_nr"}),
    ("H24", HEAD, "make work orders for these", MAP, "B", {"confirm": "work orders", "has_card": ["own ward"], "hasnt_card": ["Ward 29 zone"]}),
    ("H25", HEAD, "Why this colour?", sel("building", "{b_matched}"), None, {"tool": "explain_this", "has": ["Grey"], "hasnt": ["Pink", "Light blue", "red"]}),
    ("H26", HEAD, "Why this colour?", sel("building", "{b_no_record}"), None, {"tool": "explain_this", "has": ["Pink"], "hasnt": ["Grey", "Light blue"]}),
    ("H27", HEAD, "why is it this color", sel("building", "{b_discrepancy}"), None, {"tool": "explain_this", "has": ["Light blue"], "hasnt": ["Grey", "Pink"]}),
    ("H28", HEAD, "Why this colour?", sel("asset", "{a_light}"), None, {"tool": "explain_this", "has": ["Orange", "streetlight"]}),
    ("H29", HEAD, "Show its history", sel("building", "{b_no_record}"), None, {"tool": "property_timeline"}),
    ("H30", HEAD, "approve {req_waiting}", MAP, None, {"confirm": "{req_waiting}"}),
    ("H31", HEAD, "hi", MAP, None, {"notools": True, "has": ["Hello"]}),
    ("H32", HEAD, "what's the weather today", MAP, None, {"notools": True, "has": ["only help", "can only"]}),
    ("H33", HEAD, "Overdue work orders in South zone", MAP, None, {"tool": "list_work_orders", "n": "south_overdue"}),
    ("H34", HEAD, "Assign WO-N-0010 to Ravi", MAP, None, {"has": ["zonal office"], "hasnt": ["Confirm"]}),
    ("H35", HEAD, "Overdue work orders", MAP, "C", {"tool": "list_work_orders", "n": "head_overdue"}),
    ("H36", HEAD, "Remind officers about these", MAP, "C", {"tool": "remind_officers"}),
    ("Z01", ZONAL, "Overdue in my zone", MAP, None, {"tool": "list_work_orders", "n": "north_overdue"}),
    ("Z02", ZONAL, "approve requests", MAP, None, {"has": ["Only Head office"], "no_next": True}),
    ("Z03", ZONAL, "Shops not in register", MAP, "D", {"tool": "find_places", "n": "shops_nr"}),
    ("Z04", ZONAL, "send them to South zone", MAP, "D", {"has": ["only", "North"], "hasnt": ["Confirm or Cancel"]}),
    ("Z05", ZONAL, "என் மண்டலத்தில் தாமதமானவை", MAP, None, {"tool": "list_work_orders", "n": "north_overdue", "lang": "ta"}),
    ("Z06", ZONAL, "How many work orders does my zone have", MAP, None, {"tool": "list_work_orders", "n": "north_total"}),
    ("Z07", ZONAL, "How do I assign an officer?", MAP, None, {"tool": "guide"}),
    ("Z08", ZONAL, "Remind officers about the overdue work orders in my zone", MAP, None, {"tool": "remind_officers"}),
    ("Z09", ZONAL, "make work orders for these", MAP, "D", {"confirm": "work orders", "has_card": ["North"]}),
    ("F01", FIELD, "Next job", {"page": "field"}, None, {"tool": "next_job"}),
    ("F02", FIELD, "show me the zone scorecard", {"page": "field"}, None, {"has": ["for the zonal and Head offices", "offices"], "no_next": True}),
    ("F03", FIELD, "Explain step 3", {"page": "field"}, None, {"tool": "explain_step"}),
    ("F04", FIELD, "அடுத்த வேலை", {"page": "field"}, None, {"tool": "next_job", "lang": "ta"}),
    ("F05", FIELD, "How do I submit?", {"page": "field"}, None, {"tool": "guide"}),
    ("F06", FIELD, "make work orders for these", {"page": "field"}, None, {"has": ["zonal", "offices"], "hasnt": ["Confirm or Cancel"]}),
    ("F07", FIELD, "how many jobs do I have", {"page": "field"}, None, {"not_tool": "page_help", "anytool": True}),
    ("F08", FIELD, "tell me a joke", {"page": "field"}, None, {"notools": True}),
    ("F09", FIELD, "Thanks", {"page": "field"}, None, {"notools": True}),
    # D92: Tanglish (Tamil in English letters), answered in the language chosen in the panel (send_lang), never in Tanglish
    ("T01", HEAD, "Ward 29 la evlo kadai register la illa?", MAP, None, {"send_lang": "ta", "tool": "find_places", "n": "shops_nr", "lang": "ta"}),
    ("T02", HEAD, "Ward 29 la evlo kadai register la illa?", MAP, None, {"send_lang": "en", "tool": "find_places", "n": "shops_nr", "lang": "en", "hasnt": ["illa", "evlo", "kadai"]}),
    ("T03", HEAD, "overdue evlo irukku", MAP, None, {"send_lang": "en", "tool": "list_work_orders", "n": "head_overdue", "lang": "en", "hasnt": ["evlo", "irukku"]}),
    ("T04", HEAD, "overdue evlo irukku", MAP, None, {"send_lang": "ta", "tool": "list_work_orders", "n": "head_overdue", "lang": "ta"}),
    ("T05", FIELD, "adutha velai enna", {"page": "field"}, None, {"send_lang": "ta", "tool": "next_job", "lang": "ta"}),
    ("T06", FIELD, "adutha velai enna", {"page": "field"}, None, {"send_lang": "en", "tool": "next_job", "lang": "en", "hasnt": ["velai", "adutha"]}),
    ("T07", HEAD, "iruttu idangal evlo irukku", MAP, None, {"send_lang": "en", "tool": "find_places", "n": "gaps", "lang": "en"}),
    ("T08", ZONAL, "vadakku mandalam la thamatham aana velai evlo", MAP, None, {"send_lang": "ta", "tool": "list_work_orders", "n": "north_overdue", "lang": "ta"}),
    ("T09", HEAD, "evlo theru vilakku irukku", MAP, None, {"send_lang": "ta", "tool": "find_places", "n": "streetlights", "lang": "ta"}),
    ("T10", HEAD, "inniku surukkam kaattu", MAP, None, {"send_lang": "en", "tool": "today_summary", "lang": "en"}),
    ("T11", HEAD, "adutha velai enna", MAP, None, {"send_lang": "ta", "tool": "today_summary", "lang": "ta"}),
    # D92: how-to questions get the answer for THAT task, never the generic page help; unknown = "not sure. Try: …"
    ("W01", HEAD, "How to see the building names", MAP, None, {"tool": "how_to", "has": ["Tap a building", "Sign"], "hasnt": ["this page shows"]}),
    ("W02", HEAD, "How do I see the photo of a building?", MAP, None, {"tool": "how_to", "has": ["Street View photo"]}),
    ("W03", HEAD, "How do I see the overdue work orders?", MAP, None, {"tool": "how_to", "has": ["Overdue"]}),
    ("W04", HEAD, "How can I download a report?", MAP, None, {"tool": "how_to", "has": ["Report"]}),
    ("W05", HEAD, "How do I see only one street?", MAP, None, {"tool": "how_to", "has": ["street"]}),
    ("W06", ZONAL, "How do I see the history of a building?", MAP, None, {"tool": "how_to", "has": ["View timeline"]}),
    ("W07", HEAD, "How do I read the map colours?", MAP, None, {"tool": "how_to", "has": ["pink", "Pink"]}),
    ("W08", HEAD, "How do I switch to another area?", MAP, None, {"tool": "how_to", "has": ["area"]}),
    ("W09", FIELD, "How do I take the photo?", {"page": "field"}, None, {"tool": "how_to", "has": ["camera"]}),
    ("W10", FIELD, "How do I tell the office I can't find the building?", {"page": "field"}, None, {"tool": "how_to", "has": ["Can’t find it"]}),
    ("W11", HEAD, "How do I fly to the moon?", MAP, None, {"tool": "how_to", "has": ["not sure about that", "Try:"], "hasnt": ["this page shows"]}),
    ("W12", HEAD, "kattidam peyar eppadi paakanum", MAP, None, {"send_lang": "ta", "tool": "how_to", "lang": "ta"}),
    ("W13", HEAD, "What does this page show?", MAP, None, {"tool": "page_help"}),
]


def marker():
    return {"X-GC-Test-Run": AddressKey(Settings().data_dir).test_marker()}


class Client:
    def __init__(self, api):
        self.api, self.h, self.ck = api, marker(), {}
        with open(os.path.join(ROOT, "data", "org", "demo_users.local.json"), encoding="utf-8") as f:
            self.pw = json.load(f)

    def login(self, u):
        if u not in self.ck:
            r = requests.post(f"{self.api}/auth/login", json={"username": u, "password": self.pw[u]["password"]}, headers=self.h, timeout=30)
            r.raise_for_status()
            self.ck[u] = {"gc_session": r.cookies.get("gc_session")}
        return self.ck[u]

    def get(self, u, path, **params):
        r = requests.get(f"{self.api}{path}", params=params, cookies=self.login(u), headers=self.h, timeout=120)
        r.raise_for_status()
        return r.json()

    def ask(self, u, text, chat, ctx, lang=None):
        for _ in range(12):
            r = requests.post(f"{self.api}/copilot/ask", json={"chat_id": chat, "text": text, "context": ctx, **({"lang": lang} if lang else {})},
                              cookies=self.login(u), headers=self.h, timeout=120)
            if r.status_code == 429:                 # 20 questions per 5 minutes per user (the test marker skips it since D91)
                time.sleep(30)
                continue
            if r.status_code in (500, 503) and ("database" in r.text.lower() or "OperationalError" in r.text):
                time.sleep(2)                        # the test database's first-connection blip: ask again
                continue
            r.raise_for_status()
            j = r.json()
            return j["chat_id"], j["message"]
        raise RuntimeError("rate limited")


def reference(c):
    """the numbers the app's own pages show (Map cards of Ward 29, Zones, Orders, Today, Requests)"""
    rows = c.get(HEAD, "/areas/ward29/buildings", page_size=500)["rows"]
    assets = c.get(HEAD, "/areas/ward29/assets", page_size=500)["rows"]
    gaps = c.get(HEAD, "/areas/ward29/geojson", layers="gaps")["features"]
    use = lambda b: ((b.get("attributes") or {}).get("use") or {}).get("value")
    fl = lambda b: ((b.get("attributes") or {}).get("floors") or {}).get("value")
    shops_nr = [b for b in rows if b["match_status"] == "no_record" and use(b) in ("commercial", "mixed")]
    area = c.get(HEAD, "/areas/ward29")
    sc = [z for z in c.get(HEAD, "/scorecard")["zones"] if z.get("metrics")]
    top = max(sc, key=lambda z: z["metrics"]["overdue"])
    zones = {z["name"]: z["id"] for z in c.get(HEAD, "/workorders/meta")["zones"]}
    brief = {l["key"]: l["n"] for l in c.get(HEAD, "/briefing")["lines"]}
    reqs = c.get(HEAD, "/requests")
    waiting = [r for r in reqs["rows"] if r["status"] == "requested"]
    first = lambda st: next(b["id"] for b in rows if b["match_status"] == st)
    return {
        "buildings": len(rows), "visible": (area.get("overture_coverage") or {}).get("y_visible"),
        "no_record": sum(b["match_status"] == "no_record" for b in rows),
        "discrepancy": sum(b["match_status"] == "discrepancy" for b in rows),
        "gaps": len(gaps), "streetlights": sum(a["type"] == "streetlight" for a in assets), "poles": sum(a["type"] == "pole" for a in assets),
        "shops_nr": len(shops_nr), "shops_sakthi": sum("sakthi" in (b["street"] or "").lower() for b in shops_nr),
        "shops_3plus": sum(1 for b in rows if use(b) in ("commercial", "mixed") and isinstance(fl(b), (int, float)) and fl(b) >= 3),
        "top_zone": top["name"], "top_zone_overdue": top["metrics"]["overdue"],
        "head_overdue": c.get(HEAD, "/workorders", overdue=True, page_size=1)["total"],
        "south_overdue": c.get(HEAD, "/workorders", overdue=True, zone=zones["South"], page_size=1)["total"],
        "north_overdue": c.get(ZONAL, "/workorders", overdue=True, page_size=1)["total"],
        "north_total": c.get(ZONAL, "/workorders", page_size=1)["total"],
        "today_overdue": brief.get("overdue"), "requests_waiting": reqs.get("waiting"),
        "req_waiting": waiting[0]["number"] if waiting else "AR-0000",
        "b_matched": first("matched"), "b_no_record": first("no_record"), "b_discrepancy": first("discrepancy"),
        "a_light": next(a["id"] for a in assets if a["type"] == "streetlight"),
    }


def fill(x, ref):
    if isinstance(x, str):
        return re.sub(r"\{(\w+)\}", lambda m: str(ref.get(m.group(1), m.group(0))), x)
    if isinstance(x, dict):
        return {k: fill(v, ref) for k, v in x.items()}
    if isinstance(x, list):
        return [fill(v, ref) for v in x]
    return x


def card_text(m):
    return json.dumps(m.get("cards") or [], ensure_ascii=False)


def check(m, exp, ref):
    """the reasons this answer fails (empty = pass)"""
    bad = []
    text = m.get("text") or ""
    tools = m.get("tools") or []
    cards = m.get("cards") or []
    words = (text + " " + card_text(m)).lower()
    if exp.get("tool") and exp["tool"] not in tools:
        bad.append(f"tool {exp['tool']} not used ({','.join(tools) or 'none'})")
    if exp.get("not_tool") and exp["not_tool"] in tools:
        bad.append(f"wrong tool {exp['not_tool']}")
    if exp.get("anytool") and not [t for t in tools if t not in ("page_help", "guide")]:
        bad.append("no data tool")
    if exp.get("notools") and tools:
        bad.append(f"looked something up ({','.join(tools)})")
    if exp.get("n"):
        want = ref.get(exp["n"])
        main = next((c for c in reversed(cards) if c.get("type") in ("places", "orders", "requests", "stat")), None)
        got = None
        if main is not None:
            got = main.get("total", main.get("value", main.get("headline")))
        nums = re.findall(r"\d[\d,]*", text)
        if str(want) not in [n.replace(",", "") for n in nums]:
            bad.append(f"answer should say {want} (page) — said {text[:80]!r}")
        if main is not None and main.get("type") in ("places", "orders") and str(got) != str(want):
            bad.append(f"card {got} ≠ page {want}")
    if exp.get("rx") and not re.search(exp["rx"], text, re.I):
        bad.append(f"says the number in the wrong place (want /{exp['rx']}/)")
    if exp.get("has") and not any(h.lower() in words for h in exp["has"]):
        bad.append(f"missing any of {exp['has']}")
    for h in exp.get("hasnt") or []:
        if re.search(rf"\b{re.escape(h.lower())}\b", text.lower()):
            bad.append(f"contradiction/unwanted {h!r}")
    if exp.get("confirm"):
        c = next((c for c in cards if c.get("type") == "confirm"), None)
        if not c:
            bad.append("no confirm card")
        elif exp["confirm"].lower() not in (c.get("title") or "").lower():
            bad.append(f"confirm title {c.get('title')!r}")
    if exp.get("has_card") and not any(h.lower() in card_text(m).lower() for h in exp["has_card"]):
        bad.append(f"card missing {exp['has_card']}")
    for h in exp.get("hasnt_card") or []:
        if h.lower() in card_text(m).lower():
            bad.append(f"card has {h!r}")
    if exp.get("lang") == "ta" and not TA.search(text):
        bad.append("not in Tamil")
    if exp.get("lang") == "en" and TA.search(text):
        bad.append("not in English")
    if exp.get("next") and not (m.get("next") or []):
        bad.append("no next-step button")
    if exp.get("no_next") and (m.get("next") or []):
        bad.append("next-step chips under the answer (D92: none after the first question)")
    # every answer: short (at most two sentences, ~300 characters), no stray tags, never page help for a number question
    if len(re.findall(r"[.!?।](\s|$)", text)) > 2 or len(text) > 320:
        bad.append(f"too long ({len(text)} chars)")
    if re.search(r"</?[a-zA-Z]+>", text):
        bad.append("stray tag in the sentence")
    return bad


def got_line(m):
    tools = ",".join(m.get("tools") or []) or "—"
    kinds = "+".join(c.get("type") for c in m.get("cards") or []) or "text"
    conf = next((c for c in m.get("cards") or [] if c.get("type") == "confirm"), None)
    text = (m.get("text") or "").strip()
    if conf:
        text = f"confirm “{conf.get('title')}” — " + " · ".join(conf.get("lines") or [])
    return f"[{tools}] {kinds}: {text[:200]}"


def run(api, label):
    c = Client(api)
    ref = reference(c)
    print(f"reference ({api}): " + ", ".join(f"{k}={v}" for k, v in ref.items() if not k.startswith(("b_", "a_"))))
    chats, out = {}, []
    for qid, user, text, ctx, chain, exp in BANK:
        text, ctx, exp = fill(text, ref), fill(ctx, ref), fill(exp, ref)
        key = (user, chain) if chain else None
        t0 = time.monotonic()
        try:
            cid, m = c.ask(user, text, chats.get(key) if key else None, ctx, exp.get("send_lang"))
        except Exception as e:                            # noqa: BLE001
            out.append({"id": qid, "user": user, "q": text, "pass": False, "fails": [f"error {e}"], "got": "error"})
            print(f"{qid} ERROR {e}")
            continue
        if key:
            chats[key] = cid
        bad = check(m, exp, ref)
        row = {"id": qid, "user": user, "q": text, "expected": expected_text(exp, ref), "got": got_line(m), "pass": not bad,
               "fails": bad, "model": m.get("model") or "rules", "fallback": bool(m.get("fallback")), "ms": int((time.monotonic() - t0) * 1000),
               "next": m.get("next") or [], "raw": {k: m.get(k) for k in ("text", "cards", "tools", "next", "model", "fallback")},
               "exp": exp}
        out.append(row)
        print(f"{qid} {'PASS' if not bad else 'FAIL'} {text[:46]:46} {row['got'][:120]}" + (f"\n      -> {'; '.join(bad)}" if bad else ""))
    n = sum(r["pass"] for r in out)
    print(f"\n{label}: {n}/{len(out)} passed")
    return {"label": label, "api": api, "reference": ref, "rows": out, "passed": n, "total": len(out)}


def expected_text(exp, ref):
    bits = []
    if exp.get("n"):
        bits.append(str(ref.get(exp["n"])))
    if exp.get("tool"):
        bits.append(exp["tool"])
    if exp.get("confirm"):
        bits.append(f"confirm “{exp['confirm']}”")
    if exp.get("has"):
        bits.append("says " + " / ".join(exp["has"]))
    if exp.get("notools"):
        bits.append("polite line, no lookup")
    if exp.get("lang") == "ta":
        bits.append("Tamil")
    return "; ".join(bits)


def table(paths):
    runs = [json.load(open(p, encoding="utf-8")) for p in paths]
    head = "| # | question | expected | " + " | ".join(r["label"] for r in runs) + " |"
    lines = [head, "|" + "---|" * (3 + len(runs))]
    for i, row in enumerate(runs[0]["rows"]):
        cells = []
        for r in runs:
            x = r["rows"][i]
            cells.append(("✅ " if x["pass"] else "❌ ") + x["got"].replace("|", "/")[:90])
        lines.append(f"| {row['id']} | {row['q'].replace('|', '/')} | {row.get('expected', '')} | " + " | ".join(cells) + " |")
    lines.append("| | **passed** | | " + " | ".join(f"**{r['passed']}/{r['total']}**" for r in runs) + " |")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://127.0.0.1:8000")
    ap.add_argument("--label", default="run")
    ap.add_argument("--out")
    ap.add_argument("--table", nargs="+")
    ap.add_argument("--rescore", nargs="+", help="re-check saved runs with the current checks (JSON files, rewritten)")
    a = ap.parse_args()
    if a.rescore:
        for path in a.rescore:
            res = json.load(open(path, encoding="utf-8"))
            exps = {q[0]: q[5] for q in BANK}
            for r in res["rows"]:
                if "raw" in r:
                    exp = fill(exps[r["id"]], res["reference"])
                    r["fails"] = check(r["raw"], exp, res["reference"])
                    r["pass"], r["got"], r["expected"] = not r["fails"], got_line(r["raw"]), expected_text(exp, res["reference"])
            res["passed"] = sum(r["pass"] for r in res["rows"])
            json.dump(res, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
            print(f"{res['label']}: {res['passed']}/{res['total']}")
        return
    if a.table:
        print(table(a.table))
        return
    s = Settings()
    if points_at_live(s.database_url, s.supabase_url) or TEST_REF not in (s.database_url or ""):
        sys.exit("refused: backend/.env does not point at the test project")
    res = run(a.api, a.label)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(res, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
