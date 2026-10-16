"""Draw and freeze the sample (PROTOCOL.md) before any method runs -> sample_frozen.json"""
import json
import random
from collections import defaultdict

from features import AreaData, candidates, tags, crop_key, load

SEED = 20261014
SAVITHA = "OLbIiTTs_0bBWaK3HMPB0w_352.8_0_2495.jpg"
PLAN = {"ward29": 80, "trichy_bharathidasan_salai": 30}


def allocate(cells, n):
    """>= 6 per non-empty cell (capped by its size), the rest proportional"""
    tot = sum(len(v) for v in cells.values())
    alloc = {c: min(len(v), max(6, round(n * len(v) / tot))) for c, v in cells.items()}
    keys = sorted(cells, key=lambda c: -len(cells[c]))
    while sum(alloc.values()) > n:
        for c in keys:
            if sum(alloc.values()) > n and alloc[c] > 6:
                alloc[c] -= 1
    while sum(alloc.values()) < n:
        grew = False
        for c in keys:
            if sum(alloc.values()) < n and alloc[c] < len(cells[c]):
                alloc[c] += 1; grew = True
        if not grew:
            break
    return alloc


def main():
    out = {"seed": SEED, "protocol": "PROTOCOL.md", "areas": {}}
    for slug, n in PLAN.items():
        A = AreaData(slug)
        pop = sorted(k for k in A.crop_idx if A.read(k))
        forced = []
        if slug == "ward29":
            spot = [s["crop"] for s in load(slug, "sign_spotcheck")["samples"]]
            forced = [SAVITHA] + [k for k in spot if k != SAVITHA]
        T = {k: tags(A, k) for k in set(pop) | set(forced)}
        cells = defaultdict(list)
        for k in pop:
            if k not in forced:
                cells[(T[k]["primary"], T[k]["cameras"])].append(k)
        rng = random.Random(f"{SEED}-{slug}")
        alloc = allocate(cells, n - len(forced))
        items, reserve = [], []
        for c in sorted(cells):
            ks = sorted(cells[c])
            rng.shuffle(ks)
            items += [(k, c, "random") for k in ks[:alloc[c]]]
            reserve += [{"crop": k, "cell": list(c)} for k in ks[alloc[c]:alloc[c] + 3]]
        for k in forced:
            items.append((k, (T[k]["primary"], T[k]["cameras"]), "savitha" if k == SAVITHA else "spotcheck_20"))
        # split
        rows = []
        if slug == "ward29":
            by_cell = defaultdict(list)
            for k, c, why in items:
                by_cell[c].append((k, why))
            for c in sorted(by_cell):
                ks = sorted(by_cell[c])
                rng.shuffle(ks)
                free = [x for x in ks if x[1] != "savitha"]
                for i, (k, why) in enumerate(free):
                    rows.append({"crop": k, "why": why, "split": "dev" if i % 2 == 0 else "test"})
                rows += [{"crop": k, "why": why, "split": "test"} for k, why in ks if why == "savitha"]
        else:
            rows = [{"crop": k, "why": why, "split": "trichy"} for k, c, why in items]
        for r in rows:
            d = A.dets[A.crop_idx[r["crop"]]]
            r.update({"slug": slug, "text": A.text(r["crop"]), "read": A.read(r["crop"]), **T[r["crop"]],
                      "pano_id": d["pano_id"], "heading": d["heading"], "pitch": d.get("pitch") or 0, "fov": d.get("fov") or 90,
                      "box": [d[q] for q in ("x1", "y1", "x2", "y2")], "candidates": candidates(A, r["crop"])})
        out["areas"][slug] = {"population_read_signs": len(pop), "cells": {f"{a}|{b}": len(v) for (a, b), v in sorted(cells.items())},
                              "alloc": {f"{a}|{b}": v for (a, b), v in sorted(alloc.items())},
                              "items": rows, "reserve": reserve}
        sp = defaultdict(int)
        for r in rows:
            sp[r["split"]] += 1
        print(slug, "population", len(pop), "sample", len(rows), dict(sp), "cells", out["areas"][slug]["cells"],
              "alloc", out["areas"][slug]["alloc"])
    with open("sample_frozen.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
