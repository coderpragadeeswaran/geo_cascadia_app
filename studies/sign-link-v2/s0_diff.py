from common import *
from collections import Counter
from geo_cascadia.config import Config
from geo_cascadia.signlink import link_signs
slug = sys.argv[1]
dets, links = load(slug, "detections"), load(slug, "sign_links")
a = area_of(slug, dets)
ids = set(a.fp_ids)
s0 = link_signs(dets, a, 4.0)
used = {v["fp"] for v in links.values()} | {v["planned"] for v in links.values()}
used.discard(None)
print("outlines referenced by saved links but absent from cache area:", len(used - ids), sorted(used - ids)[:10])
bv = load(slug, "building_views") or []
print("building_views fps absent:", len({q["fp"] for q in bv} - ids))
c = Counter()
for k, v in links.items():
    r = s0[k]
    if r["fp"] != v["fp"]:
        c[(v["rule"], r["rule"], v["fp"] in ids, v["planned"] in ids)] += 1
print(c.most_common())
