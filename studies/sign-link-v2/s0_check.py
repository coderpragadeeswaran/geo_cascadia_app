"""S0 = today's rule (D44, signlink.link_signs, margin cfg.sign_link_margin_deg) rebuilt from saved files; must equal
sign_links.json for every crop of every area."""
import sys, time
from common import *
from geo_cascadia.config import Config
from geo_cascadia.signlink import link_signs
import geo_cascadia.area as A
import requests
_real = requests.sessions.Session.request
def _no_net(self, method, url, *a, **k):
    raise SystemExit(f"network call refused: {url[:60]}")
requests.sessions.Session.request = _no_net
cfg = Config()
print("margin", cfg.sign_link_margin_deg)
for slug in (sys.argv[1:] or sorted(os.listdir(AREAS))):
    dets, links = load(slug, "detections"), load(slug, "sign_links")
    if not dets or links is None:
        print(slug, "no files"); continue
    t = time.time()
    try:
        a = area_of(slug, dets)
    except SystemExit as e:
        print(slug, "OUTLINES NOT CACHED:", e); continue
    s0 = link_signs(dets, a, cfg.sign_link_margin_deg)
    same = sum(1 for k, v in links.items() if k in s0 and s0[k]["fp"] == v["fp"] and s0[k]["planned"] == v["planned"])
    print(f"{slug:50} crops {len(links):5} rebuilt {len(s0):5} same fp {same:5}  outlines {len(a.fp_ids)}  {time.time()-t:.0f}s", flush=True)
