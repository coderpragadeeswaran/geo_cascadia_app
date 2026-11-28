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

# D92: Tanglish — Tamil written in English letters ("Ward 29 la evlo kadai register la illa?", "adutha velai enna",
# "overdue evlo irukku"). Each phrase becomes the English words the patterns (and the model) already know; the reply is
# always in the selected language (English or Tamil), never in Tanglish. Longer phrases first.
TANGLISH = [
    (r"\b(register|pathivu|pathivettil|pathivedu)\s*(la|le|il)?\s*(illa|illai|ille|illatha|illadha|illaadha|illaatha|illaadhavai|illadhavai)\w*", "not in register"),
    (r"\b(register|pathivu)\s*(kooda|oda)\s*(othu\s*pogala|porundhala|porunthala|match\s*aagala)\w*|\b(register|pathivu)\s*(la|le)?\s*vera\s*maari\w*", "differs from the register"),
    (r"\b(register|pathivu)\s*(kooda|oda)\s*(porundhuthu|porundhudhu|othu\s*pogudhu|match\s*aagudhu)\w*", "matches the register"),
    (r"\badutha\s*(velai|vela|job|veedu|idam|stop)\b", "next job"),
    (r"\b(evlo|evvalavu|evalavu|ethana|ethanai|eththanai|yethana|evla)\b", "how many"),
    (r"\b(enna|yenna|ennanu|ennaanu)\b", "what"),
    (r"\b(eppadi|epdi|eppidi|yeppadi)\b", "how do i"),
    (r"\b(enga|engey|engae)\b", "where"),
    (r"\b(kaattu|kaatu|kaminga|kaatunga|kattunga)\b", "show"),
    (r"\b(kadai|kadaigal|kadaikal|kadaingal|kadaiga)\b", "shops"),
    (r"\b(veedu|veedugal|veedukal|veedunga)\b", "houses"),
    (r"\b(kattidam|kattidangal|kattadam|kattadangal)\b", "buildings"),
    (r"\b(theru\s*vilakku\w*|theruvilakku\w*|therivilakku\w*|vilakku\w*)", "streetlights"),
    (r"\b(kambam|kambangal)\b", "poles"),
    (r"\b(iruttu|irutta|irunda|irundha)\s*(idam|idangal|pagudhi|paguthi|pakuthi)?\b", "dark stretches"),
    (r"\b(thamatham|thaamatham|thaamadham|thamadham)\w*(\s+(aana|aanadhu|aanathu|aagi)\w*)?|\blate\s*(aana|aanadhu|aanathu|aagi)\w*", "overdue"),
    (r"\b(velai|vela|velaigal)\b", "work orders"),
    (r"\b(mandalam|mandalathula|mandalathil)\b", "zone"),
    (r"\bvadakku\b", "north"), (r"\b(therku|thekku)\b", "south"), (r"\b(kizhakku|kilakku)\b", "east"),
    (r"\b(merku|maerku)\b", "west"), (r"\b(maththiya|mathiya)\b", "central"),
    (r"\b(inniku|innaiku|indru|inaikku)\b", "today"), (r"\b(surukkam|churukkam|surukam)\b", "summary"),
    (r"\b(ninaivoottu|ninaivootu|nyabagapaduthu)\w*|\bremind\s*pannu\w*", "remind officers about"),
    (r"\btheru\b", "street"), (r"\b(peyar|peru|pear)\b", "names"), (r"\bpadam\b", "photo"),
    (r"\b(varalaru|varalaaru)\b", "history"),
    (r"\bward\s*(\d{1,3})\s*(la|le|il|ku)\b", r"in ward \1"),
    (r"\b(irukku|irukka|iruku|irukkudhu|irukkuthu|irukkaa|irukkanga|irukkura|ulladhu|irukkum|irukkunu)\b", ""),
    (r"\b(pannu|pannunga|pannanum|seyyanum|seiyanum|sollu|sollunga|paakanum|paakkanum|paaka|paakka|parkka|theriyanum|theriyum)\b", ""),
    (r"\b(la|le|il|dhaan|than|thaan|da|pa|ma|nga|ah|aa|oda|ku|ellam|ellaam)\b", ""),
]
# words only Tanglish uses: one of them = the text is Tanglish, and the table above is applied
TANGLISH_HINT = (r"\b(evlo|evvalavu|evalavu|ethana|ethanai|eththanai|yethana|evla|enna|yenna|eppadi|epdi|kaattu|kaatu|kaatunga|"
                 r"kadai\w*|veedu\w*|kattidam\w*|kattadam\w*|vilakku\w*|theruvilakku\w*|kambam\w*|iruttu|irutta|thamatham\w*|"
                 r"thaamatham\w*|thaamadham\w*|velai|vela|adutha|mandalam|irukku|irukka|iruku|illa|illai|pathivu|pathivettil|"
                 r"inniku|indru|surukkam|ninaivoottu\w*|varalaru|pannu|pannunga|sollunga|enga)\b")


def tanglish(text):
    """D92: (True, the English reading) for Tamil written in English letters, else (False, text)"""
    t = " ".join((text or "").lower().replace("’", "'").split())
    if re.search(r"[஀-௿]", t) or not re.search(TANGLISH_HINT, t):
        return False, text
    out = t
    for rx, en in TANGLISH:
        out = re.sub(rx, en, out)
    out = re.sub(r"\s+([?.!,])", r"\1", " ".join(out.split())).strip(" ?.!,")
    # Tamil puts the question word last ("overdue how many", "in ward 29 how many shops not in register")
    m = re.match(r"^(.*?)\s*\b(how many|how do i|what|where|show)\b\s*(.*)$", out)
    if m and m.group(1):
        out = " ".join(x for x in (m.group(2), m.group(3), m.group(1)) if x)
    if re.match(r"^(how many|what|where|how do i)\b", out):
        out += "?"
    return True, out


# D92: "how do I …" gets the answer for THAT task (a few short steps, or the walkthrough on the real screen); page help
# only for "what does this page show"; nothing found = "I'm not sure about that. Try: …" with one suggestion.
# (kind, topic, pattern, roles) — the first match wins, so the specific ones come first.
HOWTO_WORDS = [
    ("guide", "check_visit_photo", r"photo check|visit photo|flagged (visit|photo)", ("head", "zonal")),
    ("howto", "field_not_found", r"can'?t find|cannot find|not (able to )?find|wrong building|கிடைக்கவில்லை", ("field",)),
    ("howto", "field_offline", r"no (signal|network|internet|net)\b|offline|சிக்னல்", ("field",)),
    ("howto", "field_photo", r"photo|picture|camera|படம்|புகைப்பட", ("field",)),
    ("howto", "building_names", r"\bnames?\b|signs? ?boards?|shop signs?|பெயர்", ("head", "zonal")),
    ("howto", "see_not_in_register", r"not in (the )?(property )?register|unregistered|not registered|பதிவேட்டில் இல்லா", ("head", "zonal")),
    ("howto", "see_dark", r"dark|streetlight gaps?|no streetlights?|இருண்ட", ("head", "zonal")),
    ("howto", "see_overdue", r"overdue|late (work|orders?|jobs?)|தாமத", ("head", "zonal")),
    ("howto", "see_history", r"history|timeline|what happened|வரலாறு", ("head", "zonal")),
    ("howto", "colours", r"colou?rs?|legend|map key|நிற", ("head", "zonal")),
    ("howto", "building_photo", r"photo|picture|image|street ?view|evidence|புகைப்பட|படம்", ("head", "zonal")),
    ("howto", "one_street", r"(1|one|a|single|particular|each|only|just) street|by street|street ?wise|filter|ஒரு தெரு", ("head", "zonal")),
    ("howto", "download_report", r"report|download|pdf|excel|export|அறிக்கை", ("head", "zonal")),
    ("howto", "switch_area", r"(switch|change|another|other|different|next) (area|ward)|பகுதியை மாற்ற", ("head", "zonal")),
    ("howto", "theme", r"dark mode|light mode|daylight|night mode|theme|brightness|வெளிச்ச", ("head", "zonal")),
    ("howto", "find_property", r"(find|search|look up) (a |the |any )?(property|building|work order|street)|wo-", ("head", "zonal")),
]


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


def how_to_pick(t, role):
    """D92: the tool for a how-to question: a specific answer, a walkthrough, or "not sure" (topic None)"""
    for kind, topic, rx, roles in HOWTO_WORDS:
        if role in roles and re.search(rx, t):
            return ("guide" if kind == "guide" else "how_to", {"topic": topic})
    for topic, rx in GUIDE_WORDS:
        if re.search(rx, t):
            if topic == "analyse_street" and role == "zonal":
                topic = "request_analysis"
            return ("guide", {"topic": topic})
    return ("how_to", {"topic": None})


def parse(text, role, state=None, page=None):
    t = norm(text)
    last = (state or {}).get("last_result") or {}
    # GUIDE ----------------------------------------------------------------------------------------------------
    if re.search(PAGE_HELP, t):
        return [("page_help", {})]
    if re.search(HOW_TO, t) and not re.search(r"\bhow (many|much)\b|எத்தனை", t):
        return [how_to_pick(t, role)]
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
    m = re.search(r"(?:move|push|extend|change)\b.*\b(?:due|deadline)\b.*?(?:by )?(\d+)\s*days?|(\d+)\s*more days|due (?:date )?(?:to )?(\d{4}-\d{2}-\d{2})"
                  r"|கடைசி நாள.*?(\d+)\s*நாள்", t)                  # D92: Tamil "move the due date by N days"
    if m:
        nd = m.group(1) or m.group(2) or m.group(4)
        return [("change_due_date", {"days": int(nd) if nd else None, "date": m.group(3),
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
    if re.search(r"கோரிக்கை", t) and re.search(r"காத்திரு|எனக்காக|காட்டு|எத்தனை", t):        # D92: Tamil "requests waiting for me"
        return [("analysis_requests", {"status": "requested" if re.search(r"காத்திரு", t) else None})]
    if re.search(r"request (an )?analys|analy[sz]e (this|ward|street)|ஆய்வுக் கோரிக்கை", t) and not re.search(r"cost|estimate", t):
        return [("request_analysis", {"wards": _wards(t)})]
    # READ ----------------------------------------------------------------------------------------------------
    if re.search(r"(cost|coverage|estimate|how much).*(ward)|ward.*(cost|coverage|estimate)|செலவு", t) and _wards(t):
        return [("coverage_estimate", {"wards": _wards(t)})]
    if re.search(r"why\b.*\b(this|it|red|flagged|colou?r)|why is|ஏன்", t):
        return [("explain_this", {"order": _order(t)})]
    if re.search(r"timeline|history|what happened|வரலா", t):
        return [("property_timeline", {"order": _order(t)})]
    if re.search(r"(most|which|worst|best|அதிக|எந்த).*(zone|மண்டல)|மண்டல.*(அதிக|நேரத்தில்)|zone (score|ranking)|scorecard|zones doing", t) \
            and not re.search(r"in my zone|என் மண்டல", t):
        return [("zone_stats", {"sort": "on_time" if re.search(r"best|on time|நேரத்தில்", t) else "overdue"})]
    if re.search(r"overdue|late|past due|escalat|தாமத|காலம் கடந்த", t):
        return [("list_work_orders", {"overdue": True, "escalated": bool(re.search(r"escalat", t)), "zone": _zone(t) if role == "head" else None,
                                      "officer": _officer(t)})]
    if re.search(r"owner|உரிமையாளர்", t):
        d = re.search(r"(\d+)\s*days?", t)
        return [("owner_answers", {"days": int(d.group(1)) if d else 7})]
    if re.search(r"today'?s? (summary|briefing|update|report)|^today$|\bsummary\b|briefing|what changed|since (my|the) last|my day|morning (update|report)|இன்றைய சுருக்கம்|சுருக்கம்"
                 r"|next (job|work)|what (should|do) i do|அடுத்த வேலை", t):
        return [("today_summary", {})]                  # D92: an office's "next job" ("adutha velai enna") = what needs it today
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
