"""2c: test-half breakdown by stratum, and example images (fixes / made worse) for the dev-chosen method vs today."""
import json
import os
import shutil
from collections import Counter

from PIL import Image, ImageDraw, ImageFont

import evaluate as EV

HERE = EV.HERE
M = json.load(open(os.path.join(HERE, "methods.json")))
SHOW = ["M0 today", "M3 visible span", "M3+M9", "all geometric (M1-M10)"]
STRATA = ["single_camera", "multi_camera", "small_in_front_of_big", "row_attached", "corner", "far_from_camera",
          "large_outline", "osm_outline", "microsoft_outline", "ward29", "trichy", "small_streets"]


def run(name, items):
    m = M[name]
    return EV.evaluate(getattr(EV, m["fn"]), m["p"], items)


def main():
    test = [it for it in EV.F if it["split"] == "test"]
    lines = ["stratum | n | " + " | ".join(f"{s}: correct / WRONG / box" for s in SHOW)]
    for st in STRATA:
        sub = [it for it in test if st in (it["strata"] or [])]
        cells = []
        n = None
        for s in SHOW:
            c, _ = run(s, sub)
            n = c["n"]
            k = c["n"] or 1
            cells.append(f"{100 * c['correct'] / k:.0f}% / {100 * c['wrong'] / k:.0f}% / {100 * c['box'] / k:.0f}%")
        lines.append(f"{st} | {n} | " + " | ".join(cells))
    open(os.path.join(HERE, "strata_test.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print("\n".join(lines))

    # examples: dev-chosen method vs today, both halves (labelled box / none items)
    best = "all geometric (M1-M10)"
    _, p0 = run("M0 today", EV.F)
    _, p1 = run(best, EV.F)
    a0 = {n: a for n, a, _k, _L in p0}
    ex = os.path.join(HERE, "examples")
    os.makedirs(ex, exist_ok=True)
    fixes, worse, kinds = [], [], Counter()
    for n, a, kind, L_ in p1:
        ok1 = (a[0] == "box" and kind == "box" and a[1] in L_) or (a[0] != "box" and kind == "none")
        b0 = a0[n]
        ok0 = (b0[0] == "box" and kind == "box" and b0[1] in L_) or (b0[0] != "box" and kind == "none")
        wrong1 = a[0] == "box" and not ok1
        if not ok0 and ok1:
            fixes.append(n)
        if ok0 and not ok1:
            worse.append((n, "wrong box" if wrong1 else "no box"))
        kinds[(ok0, ok1, a[0])] += 1
    font = lambda s: ImageFont.truetype("arialbd.ttf", s)
    split = {it["n"]: it["split"] for it in EV.F}
    for n, tag in [(n, "fix") for n in fixes] + worse:
        if isinstance(tag, tuple):
            continue
        t = tag if isinstance(tag, str) else "worse"
        im = Image.open(os.path.join(HERE, "review", f"{n:03d}_{split[n]}.png")).convert("RGB")
        canvas = Image.new("RGB", (im.width, im.height + 44), (12, 14, 20))
        canvas.paste(im, (0, 0))
        d = ImageDraw.Draw(canvas)
        lab = EV.L[n]["label"]
        txt = (f"label: {lab}   ·   today (M0): box {a0[n][1] or a0[n][0]}   ·   {best}: "
               f"{('box ' + p) if (p := dict((x, y) for x, y, _k, _l in p1)[n][1]) else dict((x, y) for x, y, _k, _l in p1)[n][0]}")
        d.text((12, im.height + 10), txt, fill=(255, 210, 60) if t == "fix" else (255, 120, 120), font=font(20))
        canvas.save(os.path.join(ex, f"{t.replace(' ', '_')}_{n:03d}_{split[n]}.png"))
    print("fixes", fixes)
    print("made worse", worse)


if __name__ == "__main__":
    main()
