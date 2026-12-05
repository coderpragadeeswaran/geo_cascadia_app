"""Part 2 (2b/2c): every method alone and in combinations. Parameters are chosen on the DEV half only; the TEST half is
scored once with the frozen choices. READ-ONLY on the repo.

    python evaluate.py dev            -> tune + dev table (methods.json written with the frozen parameters)
    python evaluate.py test           -> the test table with the frozen parameters (no tuning)
Scoring (items whose label is a box or "none"; "can't tell" labels are left out and reported separately):
  correct = chose a labelled box, or said "none" when the label is none;  wrong = chose a box that is not a labelled box
  (incl. when the label is none);  no box = said none / abstained while the label is a box;  gets a box = chose any box.
"""
import csv
import itertools
import json
import math
import os
import sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
F = json.load(open(os.path.join(HERE, "features.json"), encoding="utf-8"))
L = {int(r["n"]): r for r in csv.DictReader(open(os.path.join(HERE, "labels.csv"), encoding="utf-8"))}
DEPTH = json.load(open(os.path.join(HERE, "depth.json"), encoding="utf-8")) if os.path.exists(os.path.join(HERE, "depth.json")) else {}
NOVA = json.load(open(os.path.join(HERE, "nova.json"), encoding="utf-8")) if os.path.exists(os.path.join(HERE, "nova.json")) else {}
W_WRONG = 3.0


def truth(it):
    lab = L[it["n"]]["label"]
    return ("box", set(lab.split(";"))) if lab[0].isdigit() else (lab, None)


def pick(it, key, lo=None, hi=None, best="max", need=None):
    """the box with the best value of `key` (ties: detector confidence); None when no box qualifies"""
    cand = [b for b in it["boxes"] if b.get(key) is not None and (need is None or need(b))]
    if not cand:
        return None
    sgn = 1 if best == "max" else -1
    b = max(cand, key=lambda b: (sgn * b[key], b["conf"]))
    if lo is not None and b[key] < lo:
        return None
    if hi is not None and b[key] > hi:
        return None
    return b


def ans(b, abstain=False):
    if abstain:
        return ("abstain", None)
    return ("box", b["label"]) if b else ("none", None)


# ------------------------------------------------------------------ single methods
def M0(it, p):
    return ans(next((b for b in it["boxes"] if b["m0"]), None))


def M1(it, p):
    return ans(pick(it, "m1", lo=p.get("t", 1e-9)))


def M2(it, p):
    return ans(pick(it, "m2", lo=p.get("t", 1e-9)))


def M3(it, p):
    return ans(pick(it, "m3", lo=p.get("t", 1e-9)))


def M4(it, p):
    return ans(pick(it, "m4", lo=p.get("t", 1e-9)))


def M5(it, p):
    b = pick(it, "m5", hi=p.get("t", 0.5), best="min")
    return ans(b) if any(x["m5"] is not None for x in it["boxes"]) else ans(None, abstain=True)


def M6(it, p):
    return ans(pick(it, "m6", hi=p.get("t", 0.1), best="min"))


def M7(it, p):
    """joint one-to-one assignment of the photo's boxes to every outline seen in it (cost 1 - visible-span IoU)"""
    import importlib
    fps = sorted({fp for b in it["boxes"] for fp in b["vis_other"]} | {it["bid"]})
    boxes = it["boxes"]
    w = [[(b["m3"] if fp == it["bid"] else b["vis_other"].get(fp, 0.0)) for b in boxes] for fp in fps]
    sys.path.insert(0, r"C:\projects\geo-cascadia-app\backend")
    hung = importlib.import_module("app.sameimage").hungarian_max
    for i, j in hung(w):
        if fps[i] == it["bid"] and w[i][j] >= p.get("t", 1e-9):
            return ans(boxes[j])
    return ans(None)


def M8(it, p):
    if not any(b["m8"] is not None for b in it["boxes"]):
        return ans(None, abstain=True)
    return ans(pick(it, "m8", hi=p.get("t", 3.0), best="min"))


def M9(it, p):
    b = pick(it, "m9", lo=1)
    return ans(b) if b else ans(None, abstain=True)


def M10(it, p):
    faced = [b for b in it["boxes"] if b["faced"]]
    if not faced:
        return ans(None, abstain=True)
    return ans(max(faced, key=lambda b: (b["m10"], b["conf"])))


def M11(it, p):
    d = DEPTH.get(str(it["n"]))
    if not d:
        return ans(None, abstain=True)
    cand = [(abs(math.log(d[b["label"]] / it["d_t"])), b) for b in it["boxes"] if d.get(b["label"])]
    if not cand:
        return ans(None, abstain=True)
    v, b = min(cand, key=lambda t: t[0])
    return ans(b if v <= p.get("t", 0.5) else None)


def M12(it, p):
    """Nova Lite's answer (only items the base method marked uncertain were sent)"""
    v = NOVA.get(str(it["n"]))
    if v is None:
        return None
    return ("none", None) if v == "none" else ("box", v)


def M14(it, p):
    """visibility gate alone: if the target is barely visible from this camera, say none; else M3"""
    if it["vis_cols"] * 4 < p.get("min_px", 24):
        return ans(None)
    return M3(it, {"t": 1e-9})


# ------------------------------------------------------------------ the combined score
def score(it, b, p):
    m5 = min(b["m5"], 1.5) / 1.5 if b["m5"] is not None else 0.5
    m8 = (1 - min(b["m8"], 10) / 10) if b["m8"] is not None else 0.5
    d = DEPTH.get(str(it["n"]), {})
    m11 = min(abs(math.log(d[b["label"]] / it["d_t"])), 1.5) / 1.5 if d.get(b["label"]) else 0.5
    other = max(b["vis_other"].values(), default=0.0)
    return ((1 - p.get("k", 0)) * b["m3"] + p.get("k", 0) * b["m2"] + p["a"] * b["m1"] + p["b"] * min(b["m9"], 1) - p["c"] * m5 - p["d"] * (b["m6"] or 0)
            + p["e"] * (m8 - 0.5) - p["f"] * max(0.0, other - b["m3"]) - p.get("g", 0) * (m11 - 0.5)
            + p.get("h", 0) * b["m10"] * b["faced"])


def COMBO(it, p):
    if p.get("gate") and it["vis_cols"] * 4 < p["gate"]:                 # M14
        return ans(None)
    s = sorted(((score(it, b, p), b) for b in it["boxes"]), key=lambda t: (-t[0], -t[1]["conf"]))
    if not s or s[0][0] < p["none"]:
        return ans(None)
    if p.get("margin") and len(s) > 1 and s[0][0] - s[1][0] < p["margin"]:   # M13
        return ans(None, abstain=True)
    if p.get("joint"):                                                     # M7 on top: the box goes to whoever fits best
        b = s[0][1]
        if max(b["vis_other"].values(), default=0) > b["m3"] + p["joint"]:
            return ans(None, abstain=True)
    return ans(s[0][1])


# ------------------------------------------------------------------ scoring
def evaluate(fn, p, items):
    c = Counter()
    per = []
    for it in items:
        kind, L_ = truth(it)
        a = fn(it, p)
        if a is None:
            continue
        if kind == "cant_tell":
            c["ct_items"] += 1
            c["ct_box"] += a[0] == "box"
            continue
        c["n"] += 1
        if a[0] == "box":
            c["box"] += 1
            ok = kind == "box" and a[1] in L_
            c["correct" if ok else "wrong"] += 1
        else:
            c["abstain" if a[0] == "abstain" else "said_none"] += 1
            if kind == "none":
                c["correct"] += 1
            else:
                c["missed"] += 1
        per.append((it["n"], a, kind, L_))
    return c, per


def row(name, c):
    n = c["n"] or 1
    pc = lambda k: f"{100 * c[k] / n:5.1f}%"
    return (f"{name:<40} n={c['n']:>2}  correct {pc('correct')}  WRONG {pc('wrong')}  can't tell {pc('abstain')}  "
            f"said none {pc('said_none')}  gets a box {pc('box')}   [can't-tell-labelled items given a box {c['ct_box']}/{c['ct_items']}]")


def objective(c):
    return c["correct"] - W_WRONG * c["wrong"]


SINGLE = {"M0 today": (M0, [{}]), "M1 first hit (columns)": (M1, [{"t": t} for t in (1e-9, 0.2, 0.34, 0.5, 0.67)]),
          "M2 angular overlap": (M2, [{"t": t} for t in (1e-9, 0.1, 0.2, 0.3, 0.4)]),
          "M3 visible span": (M3, [{"t": t} for t in (1e-9, 0.1, 0.2, 0.3, 0.4)]),
          "M4 width check": (M4, [{"t": t} for t in (1e-9, 0.2, 0.4, 0.6)]),
          "M5 ground-contact distance": (M5, [{"t": t} for t in (0.3, 0.5, 0.7, 1.0, 9.9)]),
          "M6 height check": (M6, [{"t": t} for t in (0.05, 0.1, 0.2, 9.9)]),
          "M7 one box per building": (M7, [{"t": t} for t in (1e-9, 0.1, 0.2, 0.3)]),
          "M8 multi-view agreement": (M8, [{"t": t} for t in (1.0, 2.0, 3.0, 5.0, 99)]),
          "M9 linked signs": (M9, [{}]), "M10 photo aim prior": (M10, [{}]),
          "M11 monocular depth": (M11, [{"t": t} for t in (0.3, 0.5, 0.7, 1.0, 9.9)]),
          "M14 visibility gate (+M3)": (M14, [{"min_px": t} for t in (8, 16, 24, 40, 60)])}


def combos():
    base = dict(a=0.0, b=0.0, c=0.0, d=0.0, e=0.0, f=0.0, g=0.0, h=0.0, none=0.05, margin=0.0, gate=0, joint=None)
    grids = {
        "M2 or M3 (k)": dict(k=(0, 0.5, 1.0)),
        "M3+M1": dict(a=(0, 0.5, 1.0)),
        "M3+M5": dict(c=(0, 0.2, 0.4, 0.8)),
        "M3+M9": dict(b=(0, 0.2, 0.4)),
        "M3+M7(joint)": dict(f=(0, 0.5, 1.0, 2.0)),
        "M3+M8": dict(e=(0, 0.2, 0.4)),
        "M3+M6": dict(d=(0, 0.5, 1.0)),
        "M3+M11": dict(g=(0, 0.2, 0.4)),
        "M3+M1+M5+M7+M9": dict(a=(0, 0.5), c=(0, 0.2, 0.4), f=(0, 0.5, 1.0), b=(0, 0.2)),
        "all geometric (M1-M10)": dict(k=(0, 0.5, 1.0), a=(0, 0.5), b=(0, 0.2), c=(0, 0.2, 0.4), d=(0, 0.5), e=(0, 0.2), f=(0, 0.5, 1.0), h=(0, 0.1)),
        "all incl. depth (M1-M11)": dict(k=(0, 0.5, 1.0), b=(0, 0.2), c=(0, 0.2, 0.4), d=(0, 0.5), g=(0, 0.2, 0.4), f=(0, 0.5)),
    }
    for name, g in grids.items():
        keys = list(g)
        for vals in itertools.product(*(g[k] for k in keys)):
            for none in (0.05, 0.15, 0.25, 0.35, 0.45, 0.55):
                yield name, {**base, **dict(zip(keys, vals)), "none": none}
    # + M13 / M14 on the best full combo are tuned in main()


def tune(fn, plist, items):
    best = None
    for p in plist:
        c, _ = evaluate(fn, p, items)
        k = (objective(c), c["box"], -sum(v for v in p.values() if isinstance(v, (int, float))))
        if best is None or k > best[0]:
            best = (k, p, c)
    return best[1], best[2]


def main(split):
    items = [it for it in F if it["split"] == split]
    path = os.path.join(HERE, "methods.json")
    if split == "dev":
        frozen = {}
        print(f"DEV (n items {len(items)}), parameters chosen here, objective = correct - {W_WRONG:g} x wrong")
        for name, (fn, plist) in SINGLE.items():
            p, c = tune(fn, plist, items)
            frozen[name] = {"fn": fn.__name__, "p": p}
            print(row(name, c), " params", p)
        by = defaultdict(list)
        for name, p in combos():
            by[name].append(p)
        best_full = None
        for name, plist in by.items():
            p, c = tune(COMBO, plist, items)
            frozen[name] = {"fn": "COMBO", "p": p}
            print(row(name, c), " params", {k: v for k, v in p.items() if v})
            if name == "all geometric (M1-M10)":
                best_full = p
        # + M14 gate, + M13 abstain margin, + M7 joint veto on the full combination
        plist = [{**best_full, "gate": g, "margin": m, "joint": j} for g in (0, 16, 24, 40) for m in (0, 0.05, 0.1, 0.2)
                 for j in (None, 0.0, 0.1, 0.2)]
        p, c = tune(COMBO, plist, items)
        frozen["all + M13 abstain + M14 gate + M7 veto"] = {"fn": "COMBO", "p": p}
        print(row("all + M13 abstain + M14 gate + M7 veto", c), " params", {k: v for k, v in p.items() if v})
        json.dump(frozen, open(path, "w"), indent=1)
    else:
        frozen = json.load(open(path))
        print(f"TEST (n items {len(items)}), frozen parameters from dev")
        for name, m in frozen.items():
            c, _ = evaluate(globals()[m["fn"]], m["p"], items)
            print(row(name, c))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "dev")
