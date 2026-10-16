from features import *
from collections import Counter
A = AreaData("ward29")
pop = [k for k in A.crop_idx if A.read(k)]
nseen, gaps = Counter(), []
for k in pop:
    d = A.dets[A.crop_idx[k]]
    hs = A.hits(d)
    wide = cols_of(max(0, d["x1"] - 40), min(640, d["x2"] + 40))
    seen = sorted({hs[i][0] for i in wide if hs[i][0]})
    nseen[min(len(seen), 4)] += 1
    if len(seen) >= 2:
        gaps.append(min(A.outline(a).distance(A.outline(b)) for i, a in enumerate(seen) for b in seen[i+1:]))
print("outlines seen in sign cols+-40px:", sorted(nseen.items()))
import statistics
print("min gap among seen (n=%d): <0.5:%d <1:%d <2:%d <3:%d median %.2f" % (len(gaps), sum(g<0.5 for g in gaps), sum(g<1 for g in gaps), sum(g<2 for g in gaps), sum(g<3 for g in gaps), statistics.median(gaps)))
# same text seen from >=2 cameras, any distance
from collections import defaultdict
g = defaultdict(set)
for k in pop:
    if A.norm(k): g[A.norm(k)].add(A.dets[A.crop_idx[k]]["pano_id"])
print("texts", len(g), "seen from >=2 panos", sum(len(v) >= 2 for v in g.values()))
