"""score.py — D67 Part B (PROTOCOL.md): choose each method's parameters on the Ward 29 DEV rows only, freeze them, then
score the TEST rows and the Trichy rows once. Geometry only, from saved run files; every network call is refused.

    python score.py tune     -> dev table + params_frozen.json (then write them into PROTOCOL.md by hand)
    python score.py score    -> refuses unless PROTOCOL.md carries the frozen parameters; writes results.json
"""
import csv
import json
import os
import sys
from collections import Counter, defaultdict

import requests

def _no_net(self, method, url, *a, **k):
    raise SystemExit(f"network call refused: {url[:60]}")
requests.sessions.Session.request = _no_net

from common import *                       # noqa: E402,F401
from features import AreaData              # noqa: E402
import methods as M                        # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
GRID = {"t_contain": [0.5, 0.6, 0.7, 0.8, 0.9], "t_own": [0.5, 0.6, 0.7, 0.8, 1.0], "d_max": [2, 3, 5, 8],
        "min_agree": [1, 2]}
# "the stricter value" for ties: higher containment / ownership share, smaller distance, more methods agreeing
STRICT = {"t_contain": 1, "t_own": 1, "d_max": -1, "min_agree": 1}
FROZEN = os.path.join(HERE, "params_frozen.json")
RESULTS = os.path.join(HERE, "results.json")
METHODS = ("S0", "S1", "S2", "S3", "S4")
GROUPS = ("attached", "detached", "corner", "above", "one camera", "several cameras")


def label_rows():
    with open(os.path.join(HERE, "labels.csv"), encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    assert all(r["owner_label"] == "ok" for r in rows), "labels not confirmed by the owner"
    for r in rows:
        r["set"] = r["split"] if r["area"] == "ward29" else "trichy"
    return rows


def judge(fp, row):
    """right / wrong / cant (PROTOCOL.md Scoring): label other -> right only when the method gives no outline"""
    lab = row["label"]
    if lab == "cant_tell":
        return "cant"
    if lab == "other":
        return "right" if fp is None else "wrong"
    return "right" if fp == row["label_outline"] else "wrong"


def groups_of(row):
    return [row["stratum"], "one camera" if row["cameras"] == "one" else "several cameras"]


class Run:
    """every method's raw output for every sign crop of one area, for every grid value"""

    def __init__(self, slug):
        self.A = A = AreaData(slug)
        self.s0 = M.s0(A)
        multi = M.Multi(A)
        self.crops = sorted(A.crop_idx)
        self.s1 = {t: {k: M.s1(A, k, t) for k in self.crops} for t in GRID["t_contain"]}
        self.s2 = {t: {k: M.s2(A, k, t) for k in self.crops} for t in GRID["t_own"]}
        pts = {k: multi.point(k) for k in self.crops}
        multi.point = pts.get                                # triangulate once, reuse for every d_max
        self.s3 = {dm: {k: multi.s3(k, dm) for k in self.crops} for dm in GRID["d_max"]}
        self.n_triangulated = sum(p is not None for p in pts.values())

    def link(self, method, k, p):
        """the method's final link for crop k: (outline, flagged)"""
        s0 = self.s0.get(k)
        if method == "S0":
            return s0, False
        if method in ("S1", "S2", "S3"):
            table, key = {"S1": (self.s1, "t_contain"), "S2": (self.s2, "t_own"), "S3": (self.s3, "d_max")}[method]
            fp, ok = table[p[key]][k]
            return (fp if ok else s0), False
        outs = [self.s1[p["t_contain"]][k], self.s2[p["t_own"]][k], self.s3[p["d_max"]][k]]
        return M.s4(outs, s0, p["min_agree"])

    def changed(self, method, p):
        return sum(1 for k in self.crops if self.link(method, k, p)[0] != self.s0.get(k))


def score(run, method, p, rows):
    """counts overall and per group: right / wrong / cant / flagged (+ the kept S0 link of flagged items, judged)"""
    out = defaultdict(Counter)
    for r in rows:
        fp, flagged = run.link(method, r["crop"], p)
        j = judge(fp, r)
        for g in ["all"] + groups_of(r):
            c = out[g]
            c["n"] += 1
            if j == "cant":
                c["cant"] += 1
            elif flagged:
                c["flagged"] += 1
                c["flagged_s0_" + j] += 1
            else:
                c[j] += 1
    return {g: dict(c) for g, c in out.items()}


def objective(c):
    return c.get("right", 0) - 3 * c.get("wrong", 0)


def tune(run, dev):
    """each method's parameter on dev (right - 3 x wrong; ties -> fewer changes on all Ward 29 crops, then stricter)"""
    chosen, table = {}, {}
    for method, key in (("S1", "t_contain"), ("S2", "t_own"), ("S3", "d_max")):
        cands = []
        for v in GRID[key]:
            p = {key: v}
            c = score(run, method, p, dev)["all"]
            cands.append((-objective(c), run.changed(method, p), -STRICT[key] * v, v, c))
        cands.sort(key=lambda x: x[:3])
        chosen[key] = cands[0][3]
        table[method] = [{"value": v, "objective": -o, "changed_all_ward29": ch, **c} for o, ch, _, v, c in cands]
    cands = []
    for m in GRID["min_agree"]:
        p = {**chosen, "min_agree": m}
        c = score(run, "S4", p, dev)["all"]
        cands.append((-objective(c), run.changed("S4", p), -STRICT["min_agree"] * m, m, c))
    cands.sort(key=lambda x: x[:3])
    chosen["min_agree"] = cands[0][3]
    table["S4"] = [{"value": m, "objective": -o, "changed_all_ward29": ch, **c} for o, ch, _, m, c in cands]
    return chosen, table


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    phase = sys.argv[1] if len(sys.argv) > 1 else ""
    rows = label_rows()
    if phase == "tune":
        run = Run("ward29")
        dev = [r for r in rows if r["set"] == "dev"]
        chosen, table = tune(run, dev)
        s0 = score(run, "S0", {}, dev)["all"]
        with open(FROZEN, "w", encoding="utf-8") as f:
            json.dump({"chosen_on": "ward29 dev rows only", "params": chosen, "dev_grid": table, "dev_S0": s0}, f, indent=1)
        print("DEV (n=%d)  S0: %s" % (len(dev), s0))
        for m, t in table.items():
            for x in t:
                print(f"  {m} {x['value']!s:4} obj {x['objective']:4} right {x.get('right', 0):3} wrong {x.get('wrong', 0):3} "
                      f"flagged {x.get('flagged', 0):3} cant {x.get('cant', 0):3} changed {x['changed_all_ward29']:5}")
        print("chosen:", chosen)
        return
    if phase == "score":
        frozen = json.load(open(FROZEN, encoding="utf-8"))["params"]
        proto = open(os.path.join(HERE, "PROTOCOL.md"), encoding="utf-8").read()
        assert "## Frozen parameters" in proto and all(f"`{k}` = {v}" in proto for k, v in frozen.items()), \
            "write the frozen parameters into PROTOCOL.md first"
        res = {"params": frozen, "sets": {}}
        for slug, sets in (("ward29", ("test",)), ("trichy_bharathidasan_salai", ("trichy",))):
            run = Run(slug)
            for s in sets:
                part = [r for r in rows if r["set"] == s]
                res["sets"][s] = {m: score(run, m, frozen, part) for m in METHODS}
                res["sets"][s]["_items"] = [{"n": r["n"], "crop": r["crop"], "label": r["label"], "label_outline": r["label_outline"],
                                             "in_sample_because": r["in_sample_because"], "stratum": r["stratum"], "cameras": r["cameras"],
                                             **{m: dict(zip(("fp", "flagged"), run.link(m, r["crop"], frozen)),
                                                        judged=judge(run.link(m, r["crop"], frozen)[0], r)) for m in METHODS}}
                                            for r in part]
            res.setdefault("changed_all_crops", {})[slug] = {m: run.changed(m, frozen) for m in METHODS} | {"crops": len(run.crops)}
        with open(RESULTS, "w", encoding="utf-8") as f:
            json.dump(res, f, indent=1, ensure_ascii=False)
        for s, d in res["sets"].items():
            print(f"== {s}")
            for m in METHODS:
                a = d[m]["all"]
                print(f"  {m}: n {a['n']} right {a.get('right', 0)} wrong {a.get('wrong', 0)} cant {a.get('cant', 0)} "
                      f"flagged {a.get('flagged', 0)} (kept S0: right {a.get('flagged_s0_right', 0)} wrong {a.get('flagged_s0_wrong', 0)})")
        print("changed links, all crops:", res["changed_all_crops"])
        return
    print(__doc__)


if __name__ == "__main__":
    main()
