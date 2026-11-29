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
CONF_TH = {"pole": 0.25, "lamp_head": 0.20, "signboard": 0.30, "building": 0.30}
BASE_CONF, NMS_IOU, IMGSZ = 0.20, 0.45, 640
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


def detect(img, floor=None):
    """PIL image -> (boxes, seconds). Boxes: pole and lamp_head only, in the photo's own pixels, each class numbered left
    to right (Pole 1, Pole 2 ...). `floor`: a lower confidence for every class (the calibration's extra hard negatives)."""
    m = model()
    with _run_lock:
        t = time.perf_counter()
        res = m.predict(img, conf=min(BASE_CONF, floor or BASE_CONF), imgsz=IMGSZ, iou=NMS_IOU, agnostic_nms=True, device="cpu", verbose=False)[0]
        secs = time.perf_counter() - t
    out = []
    for b in res.boxes:
        cls = CLASSES.get(int(b.cls))
        conf = float(b.conf)
        if cls not in KEEP or conf < (floor if floor is not None else CONF_TH[cls]):
            continue
        x1, y1, x2, y2 = [round(float(v), 1) for v in b.xyxy[0]]
        out.append({"cls": cls, "conf": round(conf, 3), "x1": x1, "y1": y1, "x2": x2, "y2": y2})
    for cls in KEEP:
        mine = sorted((d for d in out if d["cls"] == cls), key=lambda d: (d["x1"] + d["x2"]) / 2)
        for i, d in enumerate(mine, 1):
            d["n"] = i
    out.sort(key=lambda d: (KEEP.index(d["cls"]), d["n"]))
    return out, secs
