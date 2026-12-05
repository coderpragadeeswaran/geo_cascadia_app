"""Part 2: pick ~80 items stratified over the 2a strata, and split them into a development half and a held-out test
half BEFORE any method is tried. Seeded; writes sample.json. READ-ONLY on the repo.

Forced in (the owner's two examples): every item on "Unnamed road between Bharathiar Road and Sankara Linganar Street"
(the small building + national hardwares both pointing at the warehouse box) and the 8th Street, Ganapathy
"Residential, not in register" buildings (the box on a compound wall).
"""
import json
import os
import random
from collections import Counter

import wb

N = 80
SEED = 20261007
QUOTA = {"small_in_front_of_big": 14, "corner": 10, "large_outline": 10, "microsoft_outline": 10, "trichy": 12,
         "single_camera": 14, "multi_camera": 14, "row_attached": 12, "far_from_camera": 12, "small_streets": 20,
         "ward29": 30}


def main():
    with open(os.path.join(wb.HERE, "items_all.json"), encoding="utf-8") as f:
        items = json.load(f)
    rnd = random.Random(SEED)
    exp = {s: {b["id"]: b for b in wb.load(s, "export.json")["buildings"]} for s in {i["slug"] for i in items}}
    forced = [i for i in items if i["slug"].startswith("unnamed_road_between_bharathiar")]
    forced += [i for i in items if i["slug"] == "ward29" and i["street"] == "8th Street, Ganapathy"
               and exp["ward29"][i["bid"]]["match_status"] == "no_record"
               and (exp["ward29"][i["bid"]]["attributes"].get("use") or {}).get("value") == "residential"]
    picked = {(i["slug"], i["bid"]): i for i in forced}
    pool = [i for i in items if (i["slug"], i["bid"]) not in picked]
    rnd.shuffle(pool)
    count = Counter(s for i in picked.values() for s in i["strata"])
    order = sorted(QUOTA, key=lambda s: sum(s in i["strata"] for i in items))      # rarest first
    while len(picked) < N:
        progress = False
        for s in order:
            if count[s] >= QUOTA[s] or len(picked) >= N:
                continue
            cand = next((i for i in pool if s in i["strata"] and i["n_building_boxes"] >= 1), None)
            if cand is None:
                continue
            pool.remove(cand)
            picked[(cand["slug"], cand["bid"])] = cand
            count.update(cand["strata"])
            progress = True
        if not progress:
            if not pool:
                break
            cand = pool.pop()                                   # quotas met: random fill
            picked[(cand["slug"], cand["bid"])] = cand
            count.update(cand["strata"])
    rows = list(picked.values())
    # dev / test split, fixed now: alternate within each area group after a seeded shuffle
    rnd2 = random.Random(SEED + 1)
    for grp in ("ward29", "trichy", "small_streets"):
      for src in ("osm_outline", "microsoft_outline"):
        g = [r for r in rows if grp in r["strata"] and src in r["strata"]]
        rnd2.shuffle(g)
        for k, r in enumerate(g):
            r["split"] = "dev" if k % 2 == 0 else "test"
    for k, r in enumerate(sorted(rows, key=lambda r: (r["slug"], r["bid"])), 1):
        r["n"] = k
    rows.sort(key=lambda r: r["n"])
    with open(os.path.join(wb.HERE, "sample.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, indent=1)
    print("picked", len(rows), "forced", len(forced), Counter(r["split"] for r in rows))
    for s in sorted(QUOTA):
        print(f"  {s:<24} {sum(s in r['strata'] for r in rows):>3}   dev {sum(s in r['strata'] and r['split'] == 'dev' for r in rows):>3}"
              f"  test {sum(s in r['strata'] and r['split'] == 'test' for r in rows):>3}")
    print("osm_outline", sum("osm_outline" in r["strata"] for r in rows))


if __name__ == "__main__":
    main()
