"""The detector for Pole capture: the Phase 1 pipeline's YOLOv8s weights, run on the CPU with the pipeline's own call
(geo_cascadia/detect.py: predict(conf=0.20, imgsz=640, iou=0.45, agnostic_nms=True) + the per-class thresholds of
geo_cascadia/config.py). Loaded once, on the first photo; one photo at a time (a lock), so the API stays usable."""
import os
import threading
import time
from pathlib import Path

# the weights: POLE_MODEL, else the copy inside the Phase 2 project (<projects - Copy>/gc-detector/best.pt, identical to
# Phase 1's production detector v8s_640_s2)
REPO = Path(__file__).resolve().parents[3]
WEIGHTS = Path(os.environ.get("POLE_MODEL") or REPO.parent / "gc-detector" / "best.pt")
MODEL_NAME = "YOLOv8s v8s_640_s2 (Phase 1 production detector)"

CLASSES = {0: "pole", 1: "lamp_head", 2: "signboard", 3: "building"}          # geo_cascadia/config.py
# Phone photos (often of a screen: glare, stripes, low contrast) need a more sensitive detector than Street View frames:
POLE_CONF = 0.15                # was 0.25 (the pipeline's)
LAMP_CONF = 0.15                # was 0.20
LOW_CONF = 0.30                 # under this a box is shown as "low confidence" (still ticked)
CONF_TH = {"pole": POLE_CONF, "lamp_head": LAMP_CONF, "signboard": 0.30, "building": 0.30}
BASE_CONF, NMS_IOU, IMGSZ = 0.15, 0.45, 1280    # input size 1280 (was 640): thin, far poles keep more pixels
AUGMENT = False                 # ultralytics test-time augmentation: OFF - it made a photo 3.0-4.2 s on the laptop
                                # (+2.7-3.9 s); without it 1.3-1.9 s with the CLAHE run (29 Nov 2026)
CLAHE = True                    # also run on a contrast-enhanced copy (CLAHE on the luminance) ...
MERGE_IOU = 0.5                 # ... and merge both runs per class with NMS at this IoU
KEEP = ("pole", "lamp_head")                                                   # what Pole capture shows

_model = None
_load_lock = threading.Lock()
_run_lock = threading.Lock()


class NoModel(RuntimeError):
    pass


def model():
    global _model
    if _model is None:
        with _load_lock:
            if _model is None:
                if not WEIGHTS.is_file():
                    raise NoModel(f"The pole detector's weights are missing ({WEIGHTS.name}).")
                try:
                    import torch
                    from ultralytics import YOLO
                except ImportError as e:
                    raise NoModel("The pole detector is not installed on this server (ultralytics, torch).") from e
                torch.set_num_threads(max(1, min(4, os.cpu_count() or 1)))   # leave the API and the browser some CPU
                m = YOLO(str(WEIGHTS))
                names = {int(k): v for k, v in (m.names or {}).items()}
                if names and any(names.get(k) != v for k, v in CLASSES.items()):
                    raise NoModel(f"Unexpected detector classes: {names}")
                _model = m
    return _model


def clahe(img):
    """a contrast-enhanced copy: CLAHE on the luminance (L of Lab), colours kept"""
    import cv2
    import numpy as np
    from PIL import Image
    lab = cv2.cvtColor(np.asarray(img.convert("RGB")), cv2.COLOR_RGB2LAB)
    lab[:, :, 0] = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8)).apply(lab[:, :, 0])
    return Image.fromarray(cv2.cvtColor(lab, cv2.COLOR_LAB2RGB))


def _iou(a, b):
    ix = max(0.0, min(a["x2"], b["x2"]) - max(a["x1"], b["x1"])); iy = max(0.0, min(a["y2"], b["y2"]) - max(a["y1"], b["y1"]))
    i = ix * iy
    u = (a["x2"] - a["x1"]) * (a["y2"] - a["y1"]) + (b["x2"] - b["x1"]) * (b["y2"] - b["y1"]) - i
    return i / u if u > 0 else 0.0


def merge(boxes, iou=MERGE_IOU):
    """per-class NMS over the boxes of several runs (the most confident box of an overlapping group is kept)"""
    out = []
    for b in sorted(boxes, key=lambda d: -d["conf"]):
        if all(o["cls"] != b["cls"] or _iou(o, b) < iou for o in out):
            out.append(b)
    return out


def _run(m, img, conf, floor):
    res = m.predict(img, conf=conf, imgsz=IMGSZ, iou=NMS_IOU, agnostic_nms=True, augment=AUGMENT and floor is None,
                    device="cpu", verbose=False)[0]
    out = []
    for b in res.boxes:
        cls = CLASSES.get(int(b.cls))
        c = float(b.conf)
        if cls not in KEEP or c < (floor if floor is not None else CONF_TH[cls]):
            continue
        x1, y1, x2, y2 = [round(float(v), 1) for v in b.xyxy[0]]
        out.append({"cls": cls, "conf": round(c, 3), "x1": x1, "y1": y1, "x2": x2, "y2": y2})
    return out


def detect(img, floor=None):
    """PIL image -> (boxes, seconds). Boxes: pole and lamp_head only, in the photo's own pixels, each class numbered left
    to right (Pole 1, Pole 2 ...), each with `low` (conf < LOW_CONF). The photo and (CLAHE) a contrast-enhanced copy are
    both run (size IMGSZ, test-time augmentation) and merged. `floor`: a lower confidence for every class, one plain run
    (the calibration's extra hard negatives)."""
    m = model()
    with _run_lock:
        t = time.perf_counter()
        conf = min(BASE_CONF, floor or BASE_CONF)
        out = _run(m, img, conf, floor)
        if CLAHE and floor is None:
            out = merge(out + _run(m, clahe(img), conf, floor))
        secs = time.perf_counter() - t
    for d in out:
        d["low"] = d["conf"] < LOW_CONF
    number(out)
    return out, secs


def number(boxes):
    """each class numbered left to right (Pole 1, Pole 2 ...), in place; sorted poles first"""
    for cls in KEEP:
        mine = sorted((d for d in boxes if d["cls"] == cls), key=lambda d: (d["x1"] + d["x2"]) / 2)
        for i, d in enumerate(mine, 1):
            d["n"] = i
    boxes.sort(key=lambda d: (KEEP.index(d["cls"]), d["n"]))
    return boxes
