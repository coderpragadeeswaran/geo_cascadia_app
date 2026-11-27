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
    m = re.search(r"\b(?:only |just )?(?:on|along|in) ((?:the )?[a-z0-9][a-z0-9 .'-]*?(?:road|rd|street|st|salai|nagar|gardens|layout|avenue|lane|main road))\b", t)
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


def parse(text, role, state=None, page=None):
    t = " ".join((text or "").lower().replace("’", "'").split())
    last = (state or {}).get("last_result") or {}
    # GUIDE ----------------------------------------------------------------------------------------------------
    if re.search(r"what (does|is) this (page|screen)|explain this (page|screen)|what can i do here|இந்தப் பக்கம்|இந்த திரை", t):
        return [("page_help", {})]
    if re.search(r"^(how|show me how)\b|how (do|can|should) i|how to|எப்படி", t):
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
        if re.search(r"next (job|visit|stop|place)|where (do|should) i go|what('s| is) next|அடுத்த", t) or t in ("next", "next job"):
            return [("next_job", {})]
        if re.search(r"today|my day|summary|இன்று|சுருக்கம்", t):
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
            return [("send_to_zone", {"zone": who, "order": _order(t)})]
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
    if re.search(r"today|summary|briefing|what changed|morning|இன்று|சுருக்கம்", t):
        return [("today_summary", {})]
    if re.search(r"notification|unread|bell|அறிவிப்பு", t):
        return [("notifications", {})]
    if re.search(r"request", t):
        return [("analysis_requests", {"status": "requested" if re.search(r"wait|pending", t) else None})]
    if re.search(r"\bjobs?\b|analyses|analysis status", t) and role == "head":
        return [("analysis_jobs", {})]
    # places: a refinement of the previous answer ("only on Sathy Road")
    st = _street(t)
    if last.get("type") == "places" and re.search(r"^(only|just|now|and)\b|^on\b|^in ward|^ward", t) and (st or _ward(t)):
        f = dict(last.get("filters") or {})
        if st:
            f["street"] = st
        if _ward(t):
            f["ward"] = _ward(t)
        return [("find_places", f)]
    kind = ("dark_stretches" if re.search(r"dark|no streetlight|without (a )?(street)?light|இருண்ட", t) else
            "streetlights" if re.search(r"street ?lights?|lamps?|விளக்கு", t) else
            "poles" if re.search(r"\bpoles?\b|கம்பம்", t) else None)
    reg = ("not_in_register" if re.search(r"not in (the )?(property |asset )?register|unregistered|no record|missing from|பதிவேட்டில் இல்லை|பதிவில் இல்லை", t) else
           "differs" if re.search(r"differ|mismatch|wrong (floors|use)|வேறுபடு", t) else
           "matches" if re.search(r"\bmatch(es|ed)?\b", t) else None)
    if kind or reg or _shop(t):
        args = {"kind": kind or "buildings", "register": reg or ("any" if kind else "not_in_register"),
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
