"""D98: Tamil names — street and place names for the field app (P11), and the zone / corporation / title / department
words the Tamil screens show (P14, B1).

Street and place names (POST /field/place-names, the field app only):
  - OpenStreetMap's own Tamil name (`name:ta`) where OSM has one: fetched ONCE per covered map city (Overpass, in the
    background, the first time a name is asked for; `place_names_ta_osm` remembers the city) and kept in
    `place_names_ta` (source 'osm').
  - otherwise a Tamil-script transliteration (`transliterate`), made once, the first time the name is shown, and kept
    (source 'transliteration'). An OSM name arriving later replaces it; nothing replaces an OSM name.
  - a street written as several parts ("4th Street, Tatabad / Vinobaji Street", "Ganapathy - Avarampalayam Road") is
    looked up part by part, so each part can use OSM's own name.
  Road-type words follow OSM's own Tamil names (Road -> சாலை, Street -> தெரு); everything else is spelt in Tamil letters.

Office words (zone, corporation, title, department, the demo staff names such as "North Bill Collector 1"): a fixed table,
transliteration for a name it does not know (a new city's zones). A person's real name is never changed: `person` only
rewrites names made of zone + title words (+ a number).
"""
import logging
import re
import threading
import time
from difflib import SequenceMatcher
from typing import Dict, List, Optional

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

log = logging.getLogger("geo_cascadia")
router = APIRouter(tags=["field"])

# ------------------------------------------------------------------------------------------------ fixed words
WORDS = {
    "road": "சாலை", "rd": "சாலை", "street": "தெரு", "st": "தெரு", "main": "பிரதான", "cross": "குறுக்கு",
    "lane": "சந்து", "layout": "லே-அவுட்", "colony": "காலனி", "nagar": "நகர்", "extension": "விரிவாக்கம்",
    "extention": "விரிவாக்கம்", "extn": "விரிவாக்கம்", "gardens": "கார்டன்ஸ்", "garden": "கார்டன்", "avenue": "அவென்யூ",
    "east": "கிழக்கு", "west": "மேற்கு", "north": "வடக்கு", "south": "தெற்கு", "new": "புதிய", "old": "பழைய",
    "school": "பள்ளி", "police": "காவலர்", "quarters": "குடியிருப்பு", "post": "அஞ்சல்", "office": "அலுவலகம்",
    "temple": "கோவில்", "bus": "பேருந்து", "stand": "நிலையம்", "railway": "ரயில்வே", "station": "நிலையம்",
    "market": "சந்தை", "bridge": "பாலம்", "flyover": "மேம்பாலம்", "park": "பூங்கா", "hospital": "மருத்துவமனை",
    "church": "தேவாலயம்", "mosque": "பள்ளிவாசல்", "junction": "சந்திப்பு", "bypass": "புறவழி",
    "service": "சர்வீஸ்", "ring": "ரிங்", "feet": "அடி", "dr": "டாக்டர்", "doctor": "டாக்டர்", "salai": "சாலை",
    "theru": "தெரு", "veethi": "வீதி", "pradhana": "பிரதான", "pradhna": "பிரதான", "kurukku": "குறுக்கு", "street's": "தெரு", "approx": "தோராயமாக", "and": "மற்றும்",
    # places of the covered cities (spelt as their own Tamil names)
    "coimbatore": "கோயம்புத்தூர்", "kovai": "கோவை", "tiruppur": "திருப்பூர்", "trichy": "திருச்சி",
    "tiruchirappalli": "திருச்சிராப்பள்ளி", "madurai": "மதுரை", "salem": "சேலம்", "hosur": "ஓசூர்", "chennai": "சென்னை",
    "erode": "ஈரோடு", "vellore": "வேலூர்", "thoothukudi": "தூத்துக்குடி", "tirunelveli": "திருநெல்வேலி",
    "thanjavur": "தஞ்சாவூர்", "dindigul": "திண்டுக்கல்", "nagercoil": "நாகர்கோவில்", "kumbakonam": "கும்பகோணம்",
    "karur": "கரூர்", "sivakasi": "சிவகாசி", "kanchipuram": "காஞ்சிபுரம்", "avadi": "ஆவடி", "tambaram": "தாம்பரம்",
    "cuddalore": "கடலூர்", "pudukkottai": "புதுக்கோட்டை", "karaikudi": "காரைக்குடி", "namakkal": "நாமக்கல்",
    "tiruvannamalai": "திருவண்ணாமலை", "pollachi": "பொள்ளாச்சி", "palghat": "பாலக்காடு", "palakkad": "பாலக்காடு",
    "avinashi": "அவிநாசி", "mettupalayam": "மேட்டுப்பாளையம்", "sathy": "சத்தி", "gandhipuram": "காந்திபுரம்",
    "peelamedu": "பீளமேடு", "ganapathy": "கணபதி", "ganapathi": "கணபதி", "saibaba": "சாய்பாபா", "thadagam": "தடாகம்",
    "siruvani": "சிறுவாணி", "kamarajar": "காமராஜர்", "gandhi": "காந்தி", "nehru": "நேரு", "anna": "அண்ணா",
    "periyar": "பெரியார்", "bharathiar": "பாரதியார்", "bharathiyar": "பாரதியார்", "thomas": "தாமஸ்", "sakthi": "சக்தி",
    "shakthi": "சக்தி", "shanti": "சாந்தி", "shanthi": "சாந்தி", "ashram": "ஆசிரமம்", "vinobaji": "வினோபாஜி",
    "tatabad": "டாடாபாத்", "kattabomman": "கட்டபொம்மன்", "singanallur": "சிங்காநல்லூர்", "ramanathapuram": "ராமநாதபுரம்",
    "ukkadam": "உக்கடம்", "town": "டவுன்", "hall": "ஹால்", "race": "ரேஸ்", "course": "கோர்ஸ்", "mart": "மார்ட்",
    "ammapettai": "அம்மாபேட்டை", "asthampatti": "அஸ்தம்பட்டி", "kondalampatti": "கொண்டலாம்பட்டி",
    "suramangalam": "சூரமங்கலம்", "anand": "ஆனந்த்", "ponnurangam": "பொன்னுரங்கம்", "kanuvai": "கணுவாய்",
    "krishna": "கிருஷ்ண", "bharathi": "பாரதி", "rathina": "ரத்தின",
}
# word endings of Tamil place names, longest first (the rest of the word is spelt by the rules)
ENDINGS = [
    ("palaiyam", "பாளையம்"), ("palayam", "பாளையம்"), ("goundanpudur", "கவுண்டன்புதூர்"), ("pudhur", "புதூர்"),
    ("puthur", "புத்தூர்"), ("pudur", "புதூர்"), ("nallur", "நல்லூர்"), ("mangalam", "மங்கலம்"), ("puram", "புரம்"),
    ("pettai", "பேட்டை"), ("kottai", "கோட்டை"), ("kuppam", "குப்பம்"), ("kurichi", "குறிச்சி"), ("pakkam", "பாக்கம்"),
    ("goundan", "கவுண்டன்"), ("gounden", "கவுண்டன்"), ("gounder", "கவுண்டர்"), ("goundar", "கவுண்டர்"),
    ("kaundam", "கவுண்டம்"), ("valasu", "வலசு"), ("patti", "பட்டி"), ("kulam", "குளம்"), ("malai", "மலை"),
    ("palli", "பள்ளி"), ("kovil", "கோவில்"), ("koil", "கோவில்"), ("nagar", "நகர்"), ("medu", "மேடு"),
    ("swamy", "சாமி"), ("samy", "சாமி"), ("sami", "சாமி"),
]
_END = dict(ENDINGS)
LETTER = {"A": "ஏ", "B": "பி", "C": "சி", "D": "டி", "E": "ஈ", "F": "எஃப்", "G": "ஜி", "H": "ஹெச்", "I": "ஐ", "J": "ஜே",
          "K": "கே", "L": "எல்", "M": "எம்", "N": "என்", "O": "ஓ", "P": "பி", "Q": "க்யூ", "R": "ஆர்", "S": "எஸ்", "T": "டி",
          "U": "யு", "V": "வி", "W": "டபிள்யூ", "X": "எக்ஸ்", "Y": "ஒய்", "Z": "இசட்"}

ZONE = {"north": "வடக்கு", "south": "தெற்கு", "east": "கிழக்கு", "west": "மேற்கு", "central": "மத்திய",
        "unassigned": "ஒதுக்கப்படாதது"}
TITLE = {"bill collector": "வரி வசூலர்", "junior engineer (electrical)": "இளநிலைப் பொறியாளர் (மின்)",
         "building inspector": "கட்டட ஆய்வாளர்", "zonal assistant commissioner": "மண்டல உதவி ஆணையர்",
         "assistant commissioner": "உதவி ஆணையர்", "commissioner": "ஆணையர்", "zone ac": "மண்டல உதவி ஆணையர்",
         "electrical": "மின்", "platform admin": "தள நிர்வாகி"}
DEPARTMENT = {"revenue": "வருவாய்", "engineering – electrical": "பொறியியல் – மின்", "engineering - electrical": "பொறியியல் – மின்",
              "electrical": "மின்", "town planning": "நகரமைப்பு"}
ROLE = {"field": "களப் பணியாளர்", "zonal office": "மண்டல அலுவலகம்", "head office": "தலைமை அலுவலகம்",
        "platform admin": "தள நிர்வாகி"}

# ------------------------------------------------------------------------------------------------ the spelling rules
_V = {"aa": ("ஆ", "ா"), "ai": ("ஐ", "ை"), "ee": ("ஈ", "ீ"), "ii": ("ஈ", "ீ"), "oo": ("ஊ", "ூ"), "uu": ("ஊ", "ூ"),
      "a": ("அ", ""), "i": ("இ", "ி"), "u": ("உ", "ு"), "e": ("ஏ", "ே"), "o": ("ஓ", "ோ"),
      "e_": ("எ", "ெ"), "o_": ("ஒ", "ொ")}
_C2 = {"sh": "ஷ", "zh": "ழ", "ch": "ச", "th": "த", "dh": "த", "ph": "ப", "bh": "ப", "gh": "க", "kh": "க", "jh": "ஜ"}
_C1 = {"k": "க", "g": "க", "c": "க", "q": "க", "j": "ஜ", "s": "ச", "t": "ட", "d": "ட", "n": "ன", "p": "ப", "b": "ப",
       "f": "ப", "m": "ம", "y": "ய", "r": "ர", "l": "ல", "v": "வ", "w": "வ", "h": "ஹ", "z": "ஸ"}
_VOW = set("aeiou")


def _units(w):
    """a lower-case Latin word -> [('C', letter) | ('V', key)]"""
    out, i, n = [], 0, len(w)
    while i < n:
        ch = w[i]
        two, three = w[i:i + 2], w[i:i + 3]
        if ch in _VOW or (ch == "y" and i == n - 1 and i > 0 and w[i - 1] not in _VOW):
            if two in ("au", "ou"):
                out += [("V", "a"), ("C", "வ"), ("V", "u")]
                i += 2
                continue
            if two in _V and two not in ("e_", "o_"):
                out.append(("V", two))
                i += 2
                continue
            k = "i" if ch == "y" else ch
            if k in ("e", "o"):                              # short before two consonants (Pollachi, Selvapuram)
                rest = w[i + 1:i + 3]
                if len(rest) == 2 and rest[0] not in _VOW and rest[1] not in _VOW and rest[1] != "h":
                    k += "_"
            out.append(("V", k))
            i += 1
            continue
        if three in ("ndh", "nth"):
            out += [("C", "ந"), ("C", "த")]
            i += 3
            continue
        if two in ("nd", "nt"):
            out += [("C", "ந"), ("C", "த")]
            i += 2
            continue
        if two == "ng":
            out += [("C", "ங"), ("C", "க")] if i + 2 < n and w[i + 2] in _VOW else [("C", "ங")]
            i += 2
            continue
        if two == "nk":
            out += [("C", "ங"), ("C", "க")]
            i += 2
            continue
        if two == "nj":
            out += [("C", "ஞ"), ("C", "ச")]
            i += 2
            continue
        if two == "rr":
            out += [("C", "ற"), ("C", "ற")]
            i += 2
            continue
        if two == "nn":
            out += [("C", "ன"), ("C", "ன")]
            i += 2
            continue
        if two in _C2:
            out.append(("C", _C2[two]))
            i += 2
            continue
        if ch == "x":
            out += [("C", "க"), ("C", "ஸ")]
            i += 1
            continue
        if ch == "h":                                        # an h after a vowel or a consonant is not spoken
            if i == 0 or (i + 1 < n and w[i + 1] in _VOW and w[i - 1] in _VOW):
                out.append(("C", "ஹ"))
            i += 1
            continue
        if ch in _C1:
            c = _C1[ch]
            nxt = w[i + 1] if i + 1 < n else ""
            if ch == "n" and i == 0:
                c = "ந"
            elif ch == "t" and i == 0:                       # Tiru…, Thudiyalur: a word starts with த
                c = "த"
            elif ch == "s" and nxt not in _VOW:
                c = "ஸ"
            elif ch == "c" and nxt in ("e", "i", "y"):
                c = "ச"
            out.append(("C", c))
        i += 1
    return out


def _render(u, tail=False):
    s, i = [], 0
    while i < len(u):
        kind, x = u[i]
        if kind == "C":
            if i + 1 < len(u) and u[i + 1][0] == "V":
                key = u[i + 1][1]
                if i + 2 == len(u) and key == "a" and len(u) > 2 and not tail:      # a final a is long (Siruvani, Anna)
                    key = "aa"
                s.append(x + _V[key][1])
                i += 2
                continue
            s.append(x + "்")
        else:
            s.append(_V[x][0])
        i += 1
    return "".join(s)


def _spell(w, tail=False):
    """one word without a known form, in Tamil letters (`tail`: a known ending follows, so a final a stays short)"""
    w = re.sub(r"([b-df-hj-np-tv-z])\1(?=[b-df-hj-np-tv-z]|$)", r"\1", w)   # Mills -> one l before s
    if w.endswith("ur") and len(w) > 4 and w[-3] not in _VOW:         # Thudiyalur, Karur: a long ū
        w = w[:-2] + "oor"
    return _render(_units(w), tail)


def _word(tok):
    """one word of a name: a fixed word, an ordinal, initials, a place-name ending, or spelt by the rules"""
    low = tok.lower().strip(".")
    if not low:
        return tok
    if low in WORDS:
        return WORDS[low]
    m = re.fullmatch(r"(\d+)(st|nd|rd|th)", low)
    if m:
        return f"{m[1]}வது"
    if low.isdigit():
        return tok
    if low in _END:
        return _END[low]
    if tok.isupper() and sum(ch.isalpha() for ch in tok) <= 4:        # TVS, T.V.S., RS, D (Mart)
        letters = [LETTER.get(ch, ch) for ch in tok if ch.isalpha()]
        return ".".join(letters) + ("." if len(letters) > 1 else "")
    if not low.isalpha():
        return tok
    tail = ""
    for _ in range(3):                                                # up to three known endings (…goundanpudur)
        for end, ta in ENDINGS:
            if low.endswith(end) and len(low) > len(end):
                tail = ta + tail
                low = low[:-len(end)]
                break
        else:
            break
    if low in WORDS or low in _END:
        return (WORDS.get(low) or _END[low]) + tail
    return (_spell(low, bool(tail)) if low else "") + tail


# R1: a dot ends a word ("Dr.Radhakrishnan" = "Dr." + "Radhakrishnan"); dotted initials ("T.V.S.") stay one word
_TOK = re.compile(r"(?:[A-Z]\.){2,}|[A-Za-z][A-Za-z']*\.?|\d+(?:st|nd|rd|th)?|\s+|.", re.UNICODE)


def transliterate(name):
    """an English street / place name in Tamil (punctuation, numbers and spacing kept; 'to' between two names -> –)"""
    if not name:
        return name
    s = re.sub(r"\(\s*approx\.?\s*\)", "(தோராயமாக)", name, flags=re.I)
    s = re.sub(r"\bmain\s+road\b", "பிரதான சாலை", s, flags=re.I)
    s = re.sub(r"\s+to\s+", " – ", s)
    s = re.sub(r"\b(Dr)\.(?=[A-Za-z])", r"\1. ", s, flags=re.I)    # R1: "Dr.Radhakrishnan" -> "Dr. Radhakrishnan"
    out = []
    for t in _TOK.findall(s):
        if t[0].isdigit() and not t.isdigit():         # 4th -> 4வது
            out.append(_word(t))
        elif t[0].isalpha() and t[0].isascii():
            dot = t.endswith(".") and t.lower().strip(".") not in ("approx",)
            word = _word(t.rstrip(".") if dot and not t.isupper() else t)
            out.append(word)
        else:
            out.append(t)
    return "".join(out)


# ------------------------------------------------------------------------------------------------ office words
def _key(s):
    return " ".join((s or "").lower().split())


def zone(name):
    """a zone's name in Tamil: North -> வடக்கு; Zone I -> மண்டலம் I; another name spelt in Tamil"""
    if not name:
        return name
    k = _key(name)
    if k in ZONE:
        return ZONE[k]
    m = re.fullmatch(r"zone\s+([ivx]+|\d+)", k)
    if m:
        return f"மண்டலம் {m[1].upper()}"
    return transliterate(name)


def city(name):
    return WORDS.get(_key(name)) or transliterate(name)


def corporation(name):
    """Coimbatore City Municipal Corporation -> கோயம்புத்தூர் மாநகராட்சி"""
    if not name:
        return name
    m = re.fullmatch(r"(?:greater\s+)?(.+?)\s+(?:city\s+)?(?:municipal\s+)?corporation", _key(name))
    if not m:
        return transliterate(name)
    head = "பெருநகர " if _key(name).startswith("greater ") else ""
    return f"{head}{city(m[1])} மாநகராட்சி"


def title(name):
    return TITLE.get(_key(name), name) if name else name


def department(name):
    return DEPARTMENT.get(_key(name), name) if name else name


def role(label):
    return ROLE.get(_key(label), label) if label else label


_PERSON = re.compile(r"(?:(?P<city>[a-z]+)\s+)?(?P<zone>north|south|east|west|central)\s+(?:zone\s+)?"
                     r"(?P<title>bill collector|electrical|zone ac|ac|assistant commissioner|building inspector)(?:\s+(?P<n>\d+))?")


def person(name):
    """only names made of a zone and a title ("North Bill Collector 1", "South Zone AC") are put in Tamil; a person's
    own name stays as it is (None)"""
    m = _PERSON.fullmatch(_key(name))
    if not m or (m["city"] and m["city"] not in WORDS):
        return None
    t = TITLE.get(m["title"], TITLE["zone ac"] if m["title"] == "ac" else m["title"])
    return " ".join(x for x in (WORDS.get(m["city"]) if m["city"] else None, ZONE[m["zone"]], t, m["n"]) if x)


def office_words(u):
    """the signed-in user's own line in Tamil (the field app's header and account menu): name (only a zone + title
    name), title, role, zone, department, corporation"""
    return {"name": person(u.get("name") or ""), "title": title(u.get("title")), "role": role(u.get("role_label")),
            "zone": zone(u.get("zone_name")), "department": department(u.get("department_name")),
            "corporation": corporation(u.get("corporation_name"))}


# ------------------------------------------------------------------------------------------------ R1: the same name?
# OSM's `name:ta` is used only when it is the Tamil form of the same English name. Both Tamil names (OSM's and the
# transliteration of the English one) are reduced to their consonant sounds, without the road-type words and with the
# Tamil ordinal words as digits, and compared; at least SAME_AT alike = the same name. "Sathy Main Road" against OSM's
# "டாக்டர் நஞ்சப்பா சாலை" (another official name) scores 0.22 and is not used; "Thadagam Road" / "தடாகம் சாலை" scores 1.
SAME_AT = 0.7
_GENERIC = ("சாலை", "தெரு", "பிரதான", "மெயின்", "ரோடு", "ரோட்", "வீதி", "சந்து", "குறுக்கு", "குருக்கு", "வது", "ஆம்")
_ORDINAL = {"முதல்": "1", "இரண்டாம்": "2", "மூன்றாம்": "3", "நான்காம்": "4", "ஐந்தாம்": "5", "ஆறாம்": "6",
            "ஏழாம்": "7", "எட்டாம்": "8", "ஒன்பதாம்": "9", "பத்தாம்": "10"}
_SOUND = {ch: k for chars, k in (("கஙஹ", "k"), ("சஜஸஷஞ", "s"), ("டத", "t"), ("நனண", "n"), ("பஃ", "p"), ("ம", "m"),
                                 ("ய", "y"), ("ரற", "r"), ("லளழ", "l"), ("வ", "v")) for ch in chars}


def _sounds(ta):
    for w, d in _ORDINAL.items():
        ta = ta.replace(w, d)
    for g in _GENERIC:
        ta = ta.replace(g, " ")
    out = "".join(_SOUND.get(ch, ch if ch.isdigit() else "") for ch in ta)
    return re.sub(r"(.)\1+", r"\1", out)                    # a doubled letter is one sound here


def same_name(en, ta):
    """True when OSM's Tamil name `ta` is the Tamil form of the English name `en` (not another name for the road)"""
    if not en or not ta:
        return False
    if re.search(r"[\u0B80-\u0BFF]", en):                  # the English tag is already Tamil
        return True
    a, b = _sounds(transliterate(en)), _sounds(ta)
    if not a and not b:
        return True
    return SequenceMatcher(None, a, b).ratio() >= SAME_AT


# ------------------------------------------------------------------------------------------------ street names (stored)
_PARTS = re.compile(r"(\s*,\s*|\s+/\s+|\s+[-–]\s+|\s+to\s+|\s*\(approx\.?\)\s*)", re.I)
_osm_lock = threading.Lock()
_osm_tried = {}                                       # city -> monotonic time of the last try (one try per 30 minutes)
RETRY_S = 1800


def _osm_cities(pool):
    """fetch OSM's Tamil names of every covered city not fetched yet (in a background thread, once)"""
    try:
        with pool.connection() as c:
            todo = [r[0] for r in c.execute("""select m.city from map_cities m
                                               where not exists (select 1 from place_names_ta_osm o where o.city = m.city)""").fetchall()]
    except Exception as e:                            # noqa: BLE001 - before migration 038
        log.warning("Tamil names: map cities not read (%s)", type(e).__name__)
        return
    now = time.monotonic()
    with _osm_lock:
        todo = [x for x in todo if now - _osm_tried.get(x, -RETRY_S) >= RETRY_S]
        for x in todo:
            _osm_tried[x] = now
    if todo:
        threading.Thread(target=_osm_fetch, args=(pool, todo), name="tamil-names-osm", daemon=True).start()


def _osm_fetch(pool, cities):
    from .geography import overpass
    for city_ in cities:
        try:
            with pool.connection() as c:
                b = c.execute("select ST_YMin(box), ST_XMin(box), ST_YMax(box), ST_XMax(box) from map_cities where city = %s",
                              (city_,)).fetchone()
            q = (f'[out:json][timeout:90];(way["highway"]["name"]["name:ta"]({b[0]},{b[1]},{b[2]},{b[3]});'
                 f'node["place"]["name"]["name:ta"]({b[0]},{b[1]},{b[2]},{b[3]}););out tags;')
            d = overpass(q, timeout=90, budget_s=150)
            votes = {}
            for e in d.get("elements") or []:
                t = e.get("tags") or {}
                en, ta = (t.get("name") or "").strip(), (t.get("name:ta") or "").strip()
                if en and ta and re.search(r"[஀-௿]", ta):
                    votes.setdefault(_key(en), {}).setdefault((en, ta), 0)
                    votes[_key(en)][(en, ta)] += 1
            with pool.connection() as c:
                with c.transaction():
                    for k, v in votes.items():
                        same = {pair: n for pair, n in v.items() if same_name(*pair)}     # R1: only the same name
                        if not same:
                            continue
                        (en, ta), n = max(same.items(), key=lambda kv: kv[1])
                        c.execute("""insert into place_names_ta (key, name_en, name_ta, source, osm_ways) values (%s, %s, %s, 'osm', %s)
                                     on conflict (key) do update set name_ta = excluded.name_ta, source = 'osm',
                                         osm_ways = excluded.osm_ways, made_at = now()
                                     where place_names_ta.source <> 'osm'""", (k, en, ta, n))
                    c.execute("""insert into place_names_ta_osm (city, names) values (%s, %s)
                                 on conflict (city) do update set names = excluded.names, fetched_at = now()""", (city_, len(votes)))
            log.info("Tamil names: %s OSM Tamil names for %s", len(votes), city_)
        except Exception as e:                        # noqa: BLE001 - tried again in 30 minutes
            log.info("Tamil names: OpenStreetMap did not answer for %s (%s)", city_, type(e).__name__)


def street_names(pool, names: List[str]) -> Dict[str, Optional[dict]]:
    """{English name: {ta, source}} — the stored name, else made now (OSM's part names where they exist, the rest
    transliterated) and the transliterated parts stored"""
    _osm_cities(pool)
    names = [n for n in dict.fromkeys(x.strip() for x in names if x and x.strip())][:100]
    parts = {}
    for n in names:
        for p in _PARTS.split(n):
            if p and not _PARTS.fullmatch(p):
                parts[_key(p)] = p.strip()
    keys = list({_key(n) for n in names} | set(parts))
    with pool.connection() as c:
        have, other = {}, []
        for k, en, ta, src in c.execute(
                "select key, name_en, name_ta, source from place_names_ta where key = any(%s)", (keys,)).fetchall():
            if src == "osm" and not same_name(en, ta):         # R1: OSM's tag is another name: not used
                other.append((k, en))
                continue
            have[k] = (ta, src)
        if other:
            with c.transaction():
                for k, en in other:
                    ta = transliterate(en)
                    c.execute("""update place_names_ta set name_ta = %s, source = 'transliteration', osm_ways = null, made_at = now()
                                 where key = %s and source = 'osm'""", (ta, k))
                    have[k] = (ta, "transliteration")
        new = [(k, en, transliterate(en)) for k, en in parts.items() if k not in have]
        if new:
            with c.transaction():
                for k, en, ta in new:
                    c.execute("""insert into place_names_ta (key, name_en, name_ta, source) values (%s, %s, %s, 'transliteration')
                                 on conflict (key) do nothing""", (k, en, ta))
                    have[k] = (ta, "transliteration")
    out = {}
    for n in names:
        whole = have.get(_key(n))
        if whole and whole[1] == "osm":
            out[n] = {"ta": whole[0], "source": "osm"}
            continue
        bits, srcs = [], set()
        for p in _PARTS.split(n):
            if not p:
                continue
            if _PARTS.fullmatch(p):
                bits.append(transliterate(p))         # the separators: ", " " / " " – " (approx.)
                continue
            ta, src = have.get(_key(p), (transliterate(p), "transliteration"))
            bits.append(ta)
            srcs.add(src)
        out[n] = {"ta": "".join(bits), "source": "osm" if srcs == {"osm"} else "transliteration" if srcs <= {"transliteration"} else "osm+transliteration"}
    return out


class NamesIn(BaseModel):
    names: List[str] = Field(..., max_length=100, description="English street / place names shown on the field app")


@router.post("/field/place-names")
def place_names(body: NamesIn, request: Request):
    """D98 (P11): the field app's street and place names in Tamil: {name: {ta, source: osm | transliteration |
    osm+transliteration}}. Field staff (and offices, for checking). Reads and fills the stored names only."""
    from . import audit, auth
    auth.need_principal(request)
    audit.skip(request)
    D = request.app.state.data
    names = [n[:200] for n in body.names if isinstance(n, str)]
    if D.pool is None or not D.db_online:
        return {"offline": True, "names": {n: {"ta": transliterate(n), "source": "transliteration"} for n in names}}
    return {"offline": False, "names": street_names(D.pool, names)}
