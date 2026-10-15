r"""parse_gazette_594.py — geo-admin: the ward -> zone (wards committee) lists of every corporation in the Tamil Nadu
Government Gazette Extraordinary No. 594, 14 December 2021 (Part II—Section 2, Municipal Administration and Water Supply
Department, notifications I–XVII, No. II(2)/MAWS/871(e-1…e-17)/2021).

    backend\.venv\Scripts\python tools\parse_gazette_594.py

Input: data/boundaries/gazette/tn_gazette_ex_594_2021.txt (the PDF's text: `pdftotext -layout -enc UTF-8`; the PDF is kept
next to it). The two-column table comes out of the PDF with its columns interleaved, so each notification is read as
two ordered streams: the ward-range cells ("1 to 4, 10 to 15, 18 to 21 and 25 to 30.") and the committee names, in
page order, and paired I, II, III … The parse is accepted only when, for every corporation, the number of range cells
equals the number of committees the notification constitutes ("constitutes five wards committees") AND the lists are
an exact partition of wards 1..N (no ward twice, none missing). Nothing is guessed: a notification that fails is
written with "ok": false and its reason, and is not used.

Output: data/boundaries/gazette/tn_gazette_ex_594_2021.json
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(ROOT, "data", "boundaries", "gazette")
SRC = os.path.join(DIR, "tn_gazette_ex_594_2021.txt")
OUT = os.path.join(DIR, "tn_gazette_ex_594_2021.json")
WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
         "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15}
ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"]
# a range cell: numbers, commas, "to", "and", ending with a full stop
NUM = r"\d{1,3}"
CELL = re.compile(rf"(?<![\w/(.-]){NUM}(?:\s*(?:,|to|and)\s*{NUM})*\s*\.(?!\d)")
# the city key used by the app (data/org/zones.json `city`, D53) for the corporations the app knows by name
CITY_KEY = {"Coimbatore": "coimbatore", "Madurai": "madurai", "Tiruchirappalli": "trichy", "Tiruppur": "tiruppur"}


def expand(cell):
    """'1 to 4, 10 to 15 and 25 to 30.' -> [1, 2, 3, 4, 10, …]"""
    out = []
    for part in re.split(r"\s*(?:,|\band\b)\s*", cell.rstrip(". ")):
        part = part.strip()
        if not part:
            continue
        m = re.fullmatch(rf"({NUM})\s*to\s*({NUM})", part)
        out += list(range(int(m.group(1)), int(m.group(2)) + 1)) if m else [int(part)]
    return out


def table_text(block):
    """the notification's table: from the column header to the end of the block (headers, page furniture removed)"""
    i = block.find("Ward Numbers Comprising")
    t = block[i + len("Ward Numbers Comprising the Wards Committee"):] if i >= 0 else block
    t = re.sub(r"TAMIL NADU GOVERNMENT GAZETTE EXTRAORDINARY\s*\d*", " ", t)
    t = re.sub(r"^\s*\d+\s+(?=TAMIL)", " ", t, flags=re.M)
    t = re.sub(r"NOTIFICATION-[IVXL]+\.", " ", t)
    t = re.sub(r"SHIV DAS MEENA.*", " ", t, flags=re.S)
    t = re.sub(r"\(\d\)|\(3", " ", t)                       # column numbers "(1)" "(2)" "(3)"
    t = re.sub(r"\[ *\d+ *\]|II-2 Ex\. \(594 ?\)(?:--\d+a?)?", " ", t)
    t = re.sub(r"^(\s*)\d{1,2}\.(?=\s|$)", r"\1 ", t, flags=re.M)    # the serial-number column ("1.", "12.") at a line start
    return t


def parse_block(no, block):
    head = re.search(r"constitutes\s+(\w+)\s+wards\s+committees\s+for\s+the\s+Corporation\s+of\s+([A-Z][\w ]+?)\s+and\s+each", block,
                     re.S)
    if not head:
        return None
    n = WORDS.get(head.group(1).lower())
    corp = re.sub(r"\s+", " ", head.group(2)).strip()
    act = re.search(r"read with [Ss]ection 8 of the (.+?(?:Act|Ordinance),?\s*\d{4})", block, re.S) or \
        re.search(r"section 5-A of the (.+?Act,\s*\d{4})", block, re.S | re.I)
    t = table_text(block)
    cells = [c.group(0) for c in CELL.finditer(t)]
    rest = CELL.sub(" ", t)
    rest = re.sub(r"Wards Committee-[IVX]+", " ¦ ", rest)
    # serial numbers ("1.", "12."), stray brackets / column marks
    rest = re.sub(r"(?<!\w)\d{1,2}\.(?!\d)", " ", rest)
    rest = re.sub(r"[\[\]]|\bTT\b\s*\.?|Serial|Number|Wards Committee|Ward Numbers Comprising the|\(\d\)", " ", rest)
    names = [w for w in re.findall(r"[A-Z][A-Za-z.]*(?:\.[A-Za-z.]+)*(?: Nagar)?", rest) if len(w) > 2]
    wards = [expand(c) for c in cells]
    flat = sorted(x for w in wards for x in w)
    total = max(flat) if flat else 0
    problems = []
    if n is None or len(cells) != n:
        problems.append(f"{len(cells)} ward lists for {head.group(1)} committees")
    if flat != list(range(1, total + 1)):
        dup = sorted({x for x in flat if flat.count(x) > 1})
        miss = sorted(set(range(1, total + 1)) - set(flat))
        problems.append(f"not an exact partition of 1..{total}: twice {dup}, missing {miss}")
    use_names = len(names) == n == len(wards)
    committees = [{"no": ROMAN[i] if i < len(ROMAN) else str(i + 1), "committee": f"Wards Committee-{ROMAN[i] if i < len(ROMAN) else i + 1}",
                   "name": (names[i] if use_names else None), "wards": w} for i, w in enumerate(wards)]
    return {"notification": no, "corporation": corp, "city_key": CITY_KEY.get(corp), "act": re.sub(r"\s+", " ", act.group(1)) if act else None,
            "committees_constituted": n, "wards_total": total, "committees": committees,
            "names_note": None if use_names else (f"{len(names)} committee names found for {n} committees: names left out"
                                                  if names else "the Gazette gives no committee names"),
            "ok": not problems, "problems": problems}


def main():
    with open(SRC, encoding="utf-8") as f:
        text = f.read().replace("\r\n", "\n").replace("ﬁ", "fi").replace("ﬂ", "fl")   # PDF ligatures
    parts = re.split(r"No\. II\(2\)/MAWS/871\(e-(\d+)\)/2021\.", text)
    out = []
    for i in range(1, len(parts), 2):
        r = parse_block(f"II(2)/MAWS/871(e-{parts[i]})/2021", parts[i + 1])
        if r:
            out.append(r)
    doc = {"source": "Tamil Nadu Government Gazette Extraordinary No. 594, Chennai, Tuesday, December 14, 2021, Part II—Section 2 "
                     "(Municipal Administration and Water Supply Department), notifications I–XVII",
           "url": "https://www.stationeryprinting.tn.gov.in/extraordinary/2021/594_Ex_II_2.pdf",
           "read": "2026-10-15", "parser": "tools/parse_gazette_594.py",
           "note": "Each 'Wards Committee' is the zone of the corporation. Every list is checked to be an exact partition of "
                   "wards 1..N.",
           "corporations": out}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
        f.write("\n")
    bad = 0
    for r in out:
        names = ", ".join(f"{c['no']} {c['name'] or ''}".strip() + f" ({len(c['wards'])})" for c in r["committees"])
        print(f"{'ok ' if r['ok'] else 'BAD'} {r['corporation']:<16} {r['wards_total']:>3} wards, {len(r['committees'])} committees: {names}"
              + (f"  !! {'; '.join(r['problems'])}" if r["problems"] else "") + (f"  [{r['names_note']}]" if r["names_note"] else ""))
        bad += not r["ok"]
    print(f"{len(out)} corporations, {bad} failed -> {os.path.relpath(OUT, ROOT)}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
