"""M11: monocular metric depth (Depth Anything V2, metric outdoor, small; CPU) on each sampled photo (./photos, already
fetched for the review images): median predicted depth in each building box's lower half (the facade near the ground,
where a box's distance is least mixed with the sky / what is behind). Writes depth.json {n: {box label: metres}}.
Runs in the detector venv (torch + transformers):  C:\\projects\\gc-detector\\.venv\\Scripts\\python depth.py
"""
import json
import os

import numpy as np
import torch
from PIL import Image
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = "depth-anything/Depth-Anything-V2-Metric-Outdoor-Small-hf"


def main():
    rows = json.load(open(os.path.join(HERE, "sample.json"), encoding="utf-8"))
    feats = {f["n"]: f for f in json.load(open(os.path.join(HERE, "features.json"), encoding="utf-8"))}
    proc = AutoImageProcessor.from_pretrained(MODEL)
    model = AutoModelForDepthEstimation.from_pretrained(MODEL).eval()
    out = {}
    for r in rows:
        img = Image.open(os.path.join(HERE, "photos", f"{r['n']:03d}.jpg")).convert("RGB")
        with torch.no_grad():
            pred = model(**proc(images=img, return_tensors="pt")).predicted_depth
        dm = torch.nn.functional.interpolate(pred.unsqueeze(1), size=(640, 640), mode="bicubic", align_corners=False)[0, 0].numpy()
        res = {}
        for b in feats[r["n"]]["boxes"]:
            x1, x2 = int(max(0, b["x1"])), int(min(640, b["x2"]))
            ym = int((b["y1"] + b["y2"]) / 2)
            y2 = int(min(640, b["y2"]))
            patch = dm[ym:max(ym + 1, y2), x1:max(x1 + 1, x2)]
            res[b["label"]] = round(float(np.median(patch)), 2) if patch.size else None
        out[str(r["n"])] = res
        print(r["n"], res, "target", round(feats[r["n"]]["d_t"], 1), flush=True)
    json.dump(out, open(os.path.join(HERE, "depth.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
