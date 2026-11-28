"""D90: the copilot without the model — plain patterns (English and Tamil) for the suggestion chips and the simple
questions ("overdue in my zone", "next job", "shops not in register", "only on Sathy Road", "send them to North zone").
Used when Amazon Nova is not available (no keys, expired keys, Bedrock not answering). It picks the same tools with the
same arguments the model would, so the answers (cards, numbers, confirm cards) are identical; only free wording is
missing. Returns [(tool, args)] or [] when nothing matches.
"""
import re

ZONES = r"(north|south|east|west|central|வடக்கு|தெற்கு|கிழக்கு|மேற்கு|மத்திய)"
ZONE_TA = {"வடக்கு": "North", "தெற்கு": "South", "கிழக்கு": "East", "மேற்கு": "West", "மத்திய": "Central"}


def _zone(t):
    m = re.search(ZONES + r"\s*(zone|மண்டல)?", t)
    if not m:
        return None
    z = m.group(1)
    return ZONE_TA.get(z, z.capitalize())


def _ward(t):
    m = re.search(r"(?:ward|வார்டு)\s*(?:no\.?\s*)?(\d{1,3})", t)
    return int(m.group(1)) if m else None


def _wards(t):
    m = re.search(r"(?:wards?|வார்டு)\s*((?:\d{1,3}\s*(?:,|and|&|மற்றும்)?\s*)+)", t)
    return [int(x) for x in re.findall(r"\d{1,3}", m.group(1))] if m else []


def _street(t):
    m = re.search(r"\b(?:only |just )?(?:on|along|in) ((?:the )?[a-z0-9][a-z0-9 .'-]*?\b(?:road|rd|street|st|salai|nagar|gardens|layout|avenue|lane|main road))\b", t)
    if m:
        return m.group(1).removeprefix("the ").strip()
    m = re.search(r"\b(?:only|just) (?:on |along )?([a-z0-9][a-z0-9 .'-]{2,40})$", t)
    return m.group(1).strip() if m else None


def _floors(t):
    m = re.search(r"(?:more than|over|above|>)\s*(\d+)\s*(?:visible )?floors?", t)
    if m:
        return int(m.group(1)) + 1
    m = re.search(r"(\d+)\s*\+\s*floors?|(\d+) (?:or more|and above) floors?", t)
    if m:
        return int(m.group(1) or m.group(2))
    return None


def _shop(t):
    return "shop" if re.search(r"\bshops?\b|commercial|கடை", t) else "house" if re.search(r"\bhouses?\b|homes?\b|residential|வீடு", t) else None


GUIDE_WORDS = [
    ("submit_visit", r"submit|send (my|the|a) (visit|answer)|finish (a|the) visit|record (a|the) visit|அனுப்ப|சமர்ப்பி"),
    ("start_route", r"route|navigate|வழி"),
    ("switch_language", r"language|tamil|english|மொழி"),
    ("assign_officer", r"assign|ஒதுக்க"),
    ("send_to_zone", r"send .*zone|மண்டலத்துக்கு அனுப்ப"),
    ("approve_request", r"approve|decline|ஒப்புதல்"),
    ("request_analysis", r"request (an )?analys"),
    ("analyse_street", r"analy[sz]e|new street|ஆய்வு"),
    ("change_due_date", r"due date|deadline|கடைசி நாள்"),
    ("ask_owner", r"owner|உரிமையாளர்"),
    ("check_visit_photo", r"photo check|visit photo|flagged"),
    ("review_item", r"review"),
    ("download_notices", r"notice"),
    ("read_notifications", r"notification|அறிவிப்பு"),
    ("create_work_order", r"work order|order|பணி ஆணை"),
]


# D91: a question that asks for a number or a list goes to the data, never to page help ("How many buildings did we
# check in Ward 29", "How many possible dark stretches", "Which zone …", "Show …"). Page help only for "what does this
# page show"; a walkthrough only for "how do I / how to …".
PAGE_HELP = r"what (does|is) (this|the) (page|screen)|explain (this|the) (page|screen)|what can i do (here|on this page)|இந்தப் பக்கம்|இந்த திரை"
HOW_TO = r"\bhow (do|can|should|would) (i|we)\b|\bhow to\b|^show me how\b|^how does .* work|எப்படி"
DATA_Q = (r"\bhow (many|much)\b|^(which|what|whats|what's|show|list|count|find|where|give me|tell me|any)\b|\bnumber of\b|\btotal\b"
          r"|எத்தனை|எந்த|காட்டு|பட்டியல்|எவ்வளவு")
SMALL_TALK = r"^(hi|hii+|hello|hey|vanakkam|வணக்கம்|thanks|thank you|thank u|thx|ok|okay|good (morning|afternoon|evening)|நன்றி|சரி)\b[ !.?]*$"
NUM_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10}


def norm(text):
    t = " ".join((text or "").lower().replace("’", "'").split())
    for w, n in NUM_WORDS.items():
        t = re.sub(rf"\b{w}\b", str(n), t)
    return t


def is_data_question(text):
    t = norm(text)
    return bool(re.search(DATA_Q, t)) and not re.search(PAGE_HELP, t) and not re.search(HOW_TO, t)


def small_talk(text):
    """"hi" / "thanks" / "ok": None, or 'hello' / 'thanks'"""
    t = norm(text)
    if not re.search(SMALL_TALK, t):
        return None
    return "thanks" if re.search(r"thank|thx|நன்றி", t) else "ok" if re.search(r"^(ok|okay|சரி)", t) else "hello"


def is_refinement(text, state):
    """"only on Sakthi Main Road" / "just ward 29" / "what about Sathy Road": narrows the previous list of places"""
    t = norm(text)
    last = (state or {}).get("last_result") or {}
    return (last.get("type") == "places" and bool(re.search(r"^(only|just|now|and|what about|how about)\b|^on\b|^in ward|^ward", t))
            and bool(_street(t) or _ward(t)))


def parse(text, role, state=None, page=None):
    t = norm(text)
    last = (state or {}).get("last_result") or {}
    # GUIDE ----------------------------------------------------------------------------------------------------
    if re.search(PAGE_HELP, t):
        return [("page_help", {})]
    if re.search(HOW_TO, t) and not re.search(r"\bhow (many|much)\b|எத்தனை", t):
        for topic, rx in GUIDE_WORDS:
            if re.search(rx, t):
                if topic == "analyse_street" and role == "zonal":
                    topic = "request_analysis"
                return [("guide", {"topic": topic})]
        return [("guide", {"topic": "submit_visit"})] if role == "field" else [("page_help", {})]
    # FIELD ----------------------------------------------------------------------------------------------------
    if role == "field":
        m = re.search(r"step\s*(\d)|படி\s*(\d)", t)
        if m or re.search(r"explain (the )?step|what is (this|the) step|இந்தப் படி", t):
            return [("explain_step", {"step": int(m.group(1) or m.group(2)) if m else None})]
        if re.search(r"open (the |my )?(next )?job|start (the )?visit|visit steps|வேலையைத் திற", t):
            return [("open_job", {"street": _street(t)})]
        if re.search(r"how many (jobs|visits)|my jobs|jobs (do i have|today|left)|எத்தனை வேலை", t):
            return [("next_job", {"summary": True})]
        if re.search(r"next (job|visit|stop|place)|where (do|should) i go|what('s| is) next|அடுத்த", t) or t in ("next", "next job"):
            return [("next_job", {})]
        if re.search(r"today'?s? (summary|briefing|update|report)|^today$|\bsummary\b|briefing|what changed|since (my|the) last|my day|morning (update|report)|இன்றைய சுருக்கம்|சுருக்கம்", t):
            return [("next_job", {"summary": True})]
    # ACTIONS ----------------------------------------------------------------------------------------------------
    if re.search(r"remind|நினைவூட்ட", t):
        return [("remind_officers", {"which": "them" if re.search(r"\bthem\b|these|those", t) and last.get("type") == "orders" else "overdue"})]
    if re.search(r"mark (them |all |everything )?(as )?read|clear (my )?notifications|படித்ததாக", t):
        return [("mark_read", {})]
    if re.search(r"(approve|decline|reject)\b.*request|(approve|decline) (it|this|ar-?\d+)|கோரிக்கை.*(ஒப்புதல்|மறு)", t):
        m = re.search(r"ar-?\s*(\d+)", t)
        return [("decide_request", {"decision": "decline" if re.search(r"decline|reject|மறு", t) else "approve",
                                    "request": f"AR-{m.group(1)}" if m else None})]
    if re.search(r"\b(create|make|raise|new)\b.*\bwork orders?\b|பணி ஆணை உருவாக்கு", t) and last.get("type") != "places":
        return [("create_work_orders", {})]            # no list yet (or a field officer): the tool's own plain answer
    if re.search(r"\b(send|create|make|raise)\b.*\b(them|these|those|all of them)\b|work orders? for (them|these|those)|அவற்றை|இவற்றை", t) \
            and last.get("type") == "places":
        days = re.search(r"(\d+)\s*days?", t)
        return [("create_work_orders", {"zone": _zone(t), "due_in_days": int(days.group(1)) if days else None})]
    m = re.search(r"(?:move|push|extend|change)\b.*\b(?:due|deadline)\b.*?(?:by )?(\d+)\s*days?|(\d+)\s*more days|due (?:date )?(?:to )?(\d{4}-\d{2}-\d{2})", t)
    if m:
        return [("change_due_date", {"days": int(m.group(1) or m.group(2)) if (m.group(1) or m.group(2)) else None, "date": m.group(3),
                                     "which": "them" if re.search(r"\bthem\b|these|those", t) and last.get("type") == "orders" else "this",
                                     "order": _order(t)})]
    if re.search(r"owner (link|message)|ask the owner|message (to )?the owner|உரிமையாளரிடம் கேள்", t):
        return [("prepare_owner_message", {"order": _order(t)})]
    m = re.search(r"(?:assign|give|send) (?:this|it|that|wo-?\S+)? ?to ([a-z][a-z .]+)$", t)
    if m:
        who = m.group(1).strip().removesuffix(" zone").removesuffix(" zone office")
        if _zone(who) and role == "head":
            return [("send_to_zone", {"zone": _zone(who), "order": _order(t)})]
        if role == "zonal":
            return [("assign_officer", {"officer": who, "order": _order(t)})]
        if role == "head":
            # "assign … to Ravi" is a person: only the zonal office does that (assign_officer says so plainly)
            return [("assign_officer" if re.match(r"(assign|give)\b", t) else "send_to_zone",
                     {"officer": who, "order": _order(t)} if re.match(r"(assign|give)\b", t) else {"zone": who, "order": _order(t)})]
    if re.search(r"request (an )?analys|analy[sz]e (this|ward|street)|ஆய்வுக் கோரிக்கை", t) and not re.search(r"cost|estimate", t):
        return [("request_analysis", {"wards": _wards(t)})]
    # READ ----------------------------------------------------------------------------------------------------
    if re.search(r"(cost|coverage|estimate|how much).*(ward)|ward.*(cost|coverage|estimate)|செலவு", t) and _wards(t):
        return [("coverage_estimate", {"wards": _wards(t)})]
    if re.search(r"why\b.*\b(this|it|red|flagged|colou?r)|why is|ஏன்", t):
        return [("explain_this", {"order": _order(t)})]
    if re.search(r"timeline|history|what happened|வரலாறு", t):
        return [("property_timeline", {"order": _order(t)})]
    if re.search(r"(most|which|worst|best|அதிக).*(zone|மண்டல)|zone (score|ranking)|scorecard|zones doing", t) and not re.search(r"in my zone|என் மண்டல", t):
        return [("zone_stats", {"sort": "on_time" if re.search(r"best|on time", t) else "overdue"})]
    if re.search(r"overdue|late|past due|escalat|தாமத|காலம் கடந்த", t):
        return [("list_work_orders", {"overdue": True, "escalated": bool(re.search(r"escalat", t)), "zone": _zone(t) if role == "head" else None,
                                      "officer": _officer(t)})]
    if re.search(r"owner|உரிமையாளர்", t):
        d = re.search(r"(\d+)\s*days?", t)
        return [("owner_answers", {"days": int(d.group(1)) if d else 7})]
    if re.search(r"today'?s? (summary|briefing|update|report)|^today$|\bsummary\b|briefing|what changed|since (my|the) last|my day|morning (update|report)|இன்றைய சுருக்கம்|சுருக்கம்", t):
        return [("today_summary", {})]
    if re.search(r"notification|unread|bell|அறிவிப்பு", t):
        return [("notifications", {})]
    if re.search(r"request", t):
        return [("analysis_requests", {"status": "requested" if re.search(r"wait|pending", t) else None})]
    if re.search(r"\bjobs?\b|analyses|analysis status", t) and role == "head":
        return [("analysis_jobs", {})]
    # places: a refinement of the previous answer ("only on Sathy Road")
    st = _street(t)
    if is_refinement(t, state):
        f = dict(last.get("filters") or {})
        if st:
            f["street"] = st
        if _ward(t):
            f["ward"] = _ward(t)
        return [("find_places", f)]
    kind = ("dark_stretches" if re.search(r"dark|no streetlight|without (a )?(street)?light|இருண்ட", t) else
            "poles" if re.search(r"\bpoles?\b|கம்பம்|கம்பங்கள்", t) else          # "poles with no lamp" = poles
            "streetlights" if re.search(r"street ?lights?|lamps?|விளக்கு", t) else None)
    reg = ("not_in_register" if re.search(r"not in (the )?(property |asset )?reg[a-z]*|unregist|not registered|no record|missing from|பதிவேட்டில் இல்லா|பதிவில் இல்லா|பதிவேட்டில் இல்லை|பதிவில் இல்லை", t) else
           "differs" if re.search(r"differ|mismatch|wrong (floors|use)|வேறுபடு", t) else
           "matches" if re.search(r"\bmatch(es|ed)?\b", t) else None)
    bld = bool(re.search(r"\bbuildings?\b|properties|property|கட்டட", t)) and not re.search(r"work orders?|பணி ஆணை", t)
    if kind or reg or _shop(t) or bld:
        args = {"kind": kind or "buildings", "register": reg or "any",
                "use": _shop(t) if not kind else None, "street": st, "ward": _ward(t), "zone": _zone(t), "min_floors": _floors(t),
                "area": "all" if re.search(r"\ball (areas|the city)|whole city|everywhere", t) else None}
        return [("find_places", {k: v for k, v in args.items() if v is not None})]
    if re.search(r"work orders?|orders|பணி ஆணை", t):
        return [("list_work_orders", {"zone": _zone(t) if role == "head" else None, "officer": _officer(t)})]
    return []


def _order(t):
    m = re.search(r"\b(wo-?[a-z]-?\d{1,4})\b", t)
    return m.group(1).upper() if m else None


def _officer(t):
    m = re.search(r"\b(?:with|of|assigned to|for) ([a-z][a-z]+(?: [a-z]+)?)$", t)
    if not m:
        return None
    w = m.group(1)
    return None if re.match(r"(my|the|this|all|north|south|east|west|central)\b", w) else w
