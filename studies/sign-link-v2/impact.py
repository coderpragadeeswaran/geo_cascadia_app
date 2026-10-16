"""impact.py — D67 Part B, step 5: what a sign-link method WOULD change if applied (nothing is written to any area).

From saved run files only, with the pipeline's own functions (as tools/p7a_reapply.py and tools/rebuild_register.py):
links -> relink_ocr -> relink_vlm_names -> finalize_buildings -> fill_use_from_signs -> name quality (the run's cached
Google answers, no call) -> match_by_location against
  (a) the area's SAVED synthetic register (keep it), or
  (b) a register rebuilt from the new observations (tools/rebuild_register.py's method: observed_register, the same
      seed key and the same number of planted mistakes as now).
First the S0 links must reproduce the saved attributes, names and register results exactly; otherwise the area is skipped.

    python impact.py [slug ...]          -> impact.json (method and parameters from params_frozen.json; S1 by default)
"""
import json
import os
import sys
from collections import Counter

import requests

def _no_net(self, method, url, *a, **k):
    raise SystemExit(f"network call refused: {url[:60]}")
requests.sessions.Session.request = _no_net

from common import *                       # noqa: E402,F401
from features import AreaData, CFG         # noqa: E402
import methods as M                        # noqa: E402
from geo_cascadia.match import review_queue                                   # noqa: E402
from geo_cascadia.reference import crosscheck_with_places, places_from_cache  # noqa: E402
from geo_cascadia.register import hide_truth, match_by_location, observed_register  # noqa: E402
from geo_cascadia.signlink import ocr_names, relink_ocr, relink_vlm_names      # noqa: E402
from geo_cascadia.signuse import fill_use_from_signs                          # noqa: E402
from geo_cascadia.textmatch import name_quality                               # noqa: E402
from geo_cascadia.vlm import finalize_buildings                               # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ATTR = ("use", "floors", "floors_status", "name", "name_src", "name_review")


def attributes(A, folder, links):
    buildings = load(A.slug, "buildings")
    ocr = [{**r, "fp": r.get("fp_planned", r.get("fp"))} for r in load(A.slug, "ocr")]
    ocr2 = relink_ocr(ocr, links)
    vn2 = relink_vlm_names(load(A.slug, "vlm_names", []), ocr2)
    final = finalize_buildings(buildings, ocr2, ocr_names(ocr2), vn2, load(A.slug, "vlm_buildings", []), CFG)
    final, stats = fill_use_from_signs(final, ocr2, CFG)
    xref = crosscheck_with_places(A.area, buildings, final, places_from_cache(load(A.slug, "places_cache", {}) or {}), CFG)
    q = {}
    for f in final:
        x = xref.get(f["building_id"], {})
        q[f["building_id"]] = name_quality(f.get("name"), f.get("name_src"), x.get("name_verified"))
    return final, q, stats


def matched(A, final, records):
    buildings = load(A.slug, "buildings")
    bpos = (load(A.slug, "building_positions", {}) or {}).get("by_building") or {}
    results, _, _ = match_by_location(buildings, final, hide_truth(records), bpos, CFG)
    return results


def counts(final, q, results, exp):
    asset_q = sum(1 for x in exp["review_queue"] if x["item_type"] == "asset")
    bq = [x for x in review_queue(results, []) if x["item_type"] == "building"]
    return {"names_read_clearly": sum(v == "good" for v in q.values()),
            "use_from_sign": sum((f.get("use_route") == "sign_text") for f in final),
            "use_known": sum(bool(f.get("use")) for f in final),
            "matched": sum(m["match_status"] == "matched" for m in results),
            "differs": sum(m["match_status"] == "discrepancy" for m in results),
            "not_in_register": sum(m["match_status"] == "no_record" for m in results),
            "review_items": len(bq) + asset_q}


def area_impact(slug, method, p):
    A = AreaData(slug)
    folder = os.path.join(AREAS, slug)
    exp, saved_final = load(slug, "export"), load(slug, "final_attributes")
    s0 = M.link_signs(A.dets, A.area, CFG.sign_link_margin_deg)
    if any(s0[k]["fp"] != v["fp"] for k, v in A.links.items()):
        return {"skipped": "S0 does not reproduce sign_links.json"}
    f0, q0, _ = attributes(A, folder, s0)
    F = {x["building_id"]: x for x in saved_final}
    bad = [x["building_id"] for x in f0 if any(x.get(k) != F.get(x["building_id"], {}).get(k) for k in ATTR)]
    E = {b["id"]: b for b in exp["buildings"]}
    reg, truth = load(slug, "register_synthetic"), load(slug, "planted_register_mistakes") or []
    r0 = matched(A, f0, reg)
    bad_m = [m["building_id"] for m in r0 if (m["match_status"], m["discrepancies"]) != (E[m["building_id"]]["match_status"], E[m["building_id"]]["discrepancies"])]
    if bad or bad_m:
        return {"skipped": f"saved files not reproduced ({len(bad)} attributes, {len(bad_m)} register results)"}
    before = counts(f0, q0, r0, exp)

    # the method's links: S0's, with the method's outline where it applies
    multi = M.Multi(A)
    links = json.loads(json.dumps(s0))
    changed = []
    for k, v in links.items():
        if k not in A.crop_idx:
            continue
        fp, ok = (M.s1(A, k, p["t_contain"]) if method == "S1" else M.s2(A, k, p["t_own"]) if method == "S2"
                  else multi.s3(k, p["d_max"]))
        if ok and fp != v["fp"]:
            changed.append({"crop": k, "from": v["fp"], "to": fp, "read": A.read(k), "text": A.text(k)})
            v["fp"] = fp
    f1, q1, _ = attributes(A, folder, links)
    keep = counts(f1, q1, matched(A, f1, reg), exp)
    # (b) rebuild the register from the new observations (rebuild_register.py's method, same key, same planted count)
    bpos = (load(slug, "building_positions", {}) or {}).get("by_building") or {}
    key0 = ((exp["meta"]["run"].get("register_rebuilt") or {}).get("seed_key")) or exp["meta"]["area"]
    rec1, tr1 = None, None
    for kk in range(0, 1000):
        key = key0 if kk == 0 else f"{exp['meta']['area']} #{kk}"
        rec1, tr1 = observed_register(load(slug, "buildings"), f1, bpos, CFG, key)
        if len(tr1) == len(truth):
            break
    rebuilt = counts(f1, q1, matched(A, f1, rec1), exp)
    moved_bld = {b for b in (x["building_id"] for x in f1) if any(
        (x := next(y for y in f1 if y["building_id"] == b)).get(k) != F.get(b, {}).get(k) for k in ("use", "name"))}
    return {"sign_crops": len(A.crop_idx), "links_changed": len(changed), "read_links_changed": sum(c["read"] for c in changed),
            "buildings_name_or_use_changed": len(moved_bld), "now": before, "keep_register": keep, "rebuild_register": rebuilt,
            "register_seed_key": key, "planted": len(tr1), "examples": [c for c in changed if c["read"]][:12]}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    fz = json.load(open(os.path.join(HERE, "params_frozen.json"), encoding="utf-8"))["params"]
    method = os.environ.get("METHOD", "S1")
    slugs = sys.argv[1:] or sorted(d for d in os.listdir(AREAS) if os.path.isfile(os.path.join(AREAS, d, "sign_links.json")))
    out = {"method": method, "params": fz, "areas": {}}
    for s in slugs:
        try:
            r = area_impact(s, method, fz)
        except SystemExit as e:
            r = {"skipped": str(e)}
        except Exception as e:                       # noqa: BLE001 - outlines not cached etc.: say so, go on
            r = {"skipped": f"{type(e).__name__}: {str(e)[:120]}"}
        out["areas"][s] = r
        if "skipped" in r:
            print(f"{s:44} skipped: {r['skipped']}", flush=True)
        else:
            print(f"{s:44} links {r['links_changed']:4} / {r['sign_crops']:5} (read {r['read_links_changed']:3})  bld name/use {r['buildings_name_or_use_changed']:3}"
                  f"\n{'':44} now  {r['now']}\n{'':44} keep {r['keep_register']}\n{'':44} rebuilt {r['rebuild_register']}", flush=True)
    with open(os.path.join(HERE, "impact.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()
