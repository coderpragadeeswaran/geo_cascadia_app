"""M3 (boxpick.assign) rebuilt on the study's Area must reproduce the run's box_pairs.json (level-2 runs)."""
from common import *
from geo_cascadia import boxpick
for slug in sys.argv[1:]:
    dets, saved = load(slug, "detections"), load(slug, "box_pairs")
    a = area_of(slug, dets)
    got = boxpick.assign(dets, a)["pairs"]
    key = lambda p: (p["fp"], p["pano_id"], p["heading"], p["pitch"])
    S = {key(p): (p["status"], p["box"], p["score"]) for p in saved}
    G = {key(p): (p["status"], p["box"], p["score"]) for p in got}
    print(slug, "saved", len(S), "rebuilt", len(G), "same", sum(1 for k in S if G.get(k) == S[k]),
          "missing", len(set(S) - set(G)), "extra", len(set(G) - set(S)))
