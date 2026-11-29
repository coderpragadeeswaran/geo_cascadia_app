"""Pole capture, Part 3: what a detected pole looks like, for matching it to saved poles.

  - pole crop embedding: CLIP of the pole box padded by POLE_PAD on each side;
  - context embedding: CLIP of a wider crop centred on the pole (CONTEXT_W x the box width, CONTEXT_H x its height,
    clipped to the photo), which holds the background (building, trees);
  - lamp flag: a lamp-head box overlapping the top part of the pole (see lamp_on).
Every crop is padded to a square (grey) before CLIP, so a tall thin pole is not cut by CLIP's centre crop.
The model is the Phase 1 pipeline's own CLIP (openai/clip-vit-base-patch32, geo_cascadia/localuse.py), loaded from the
local Hugging Face cache only (no download), on the CPU, once."""
import threading

import numpy as np

CLIP_NAME = "openai/clip-vit-base-patch32"
DIM = 512
POLE_PAD = 0.10
CONTEXT_W, CONTEXT_H = 3.0, 1.2
LAMP_TOP_FRAC = 0.35              # the top part of the pole box a lamp head must reach into
LAMP_SIDE = 1.0                   # how far sideways (x the pole width, at least LAMP_SIDE_MIN of its height) an arm may reach
LAMP_SIDE_MIN = 0.12

_lock = threading.Lock()
_model = None


def model():
    """(model, processor, version) — the version is the cached snapshot's commit"""
    global _model
    if _model is None:
        with _lock:
            if _model is None:
                import torch
                from transformers import CLIPModel, CLIPProcessor
                from huggingface_hub import try_to_load_from_cache
                m = CLIPModel.from_pretrained(CLIP_NAME, local_files_only=True).eval()
                proc = CLIPProcessor.from_pretrained(CLIP_NAME, local_files_only=True)
                cfg = try_to_load_from_cache(CLIP_NAME, "config.json")
                version = str(cfg).replace("\\", "/").split("/snapshots/")[1].split("/")[0] if cfg and "/snapshots/" in str(cfg).replace("\\", "/") else "unknown"
                torch.set_grad_enabled(False)
                _model = (m, proc, version)
    return _model


def version():
    return f"{CLIP_NAME}@{model()[2][:12]}"


def square(img, fill=(124, 124, 124)):
    from PIL import Image
    w, h = img.size
    s = max(w, h)
    out = Image.new("RGB", (s, s), fill)
    out.paste(img, ((s - w) // 2, (s - h) // 2))
    return out


def pole_crop(img, b):
    W, H = img.size
    w, h = b["x2"] - b["x1"], b["y2"] - b["y1"]
    return img.crop((max(0, int(b["x1"] - POLE_PAD * w)), max(0, int(b["y1"] - POLE_PAD * h)),
                     min(W, int(b["x2"] + POLE_PAD * w)), min(H, int(b["y2"] + POLE_PAD * h))))


def context_crop(img, b):
    W, H = img.size
    cx, cy = (b["x1"] + b["x2"]) / 2, (b["y1"] + b["y2"]) / 2
    w, h = (b["x2"] - b["x1"]) * CONTEXT_W, (b["y2"] - b["y1"]) * CONTEXT_H
    return img.crop((max(0, int(cx - w / 2)), max(0, int(cy - h / 2)), min(W, int(cx + w / 2)), min(H, int(cy + h / 2))))


def embed(images):
    """PIL images -> L2-normalised float32 vectors (n, 512)"""
    if not images:
        return np.zeros((0, DIM), np.float32)
    import torch
    m, proc, _ = model()
    with _lock:
        x = proc(images=[square(i.convert("RGB")) for i in images], return_tensors="pt")
        with torch.no_grad():
            f = m.get_image_features(pixel_values=x["pixel_values"])
    if not isinstance(f, torch.Tensor):              # newer transformers: an output object (as geo_cascadia/localuse.py)
        f = getattr(f, "image_embeds", None) if getattr(f, "image_embeds", None) is not None else getattr(f, "pooler_output", None)
    if f is None or f.shape[-1] != DIM:
        raise RuntimeError("CLIP returned no usable image features")
    f = f.float().numpy()
    return (f / np.linalg.norm(f, axis=1, keepdims=True)).astype(np.float32)


def lamp_on(pole, lamps):
    """a lamp-head box overlaps the top part of the pole box (or sits just beside it, on an arm)"""
    w, h = pole["x2"] - pole["x1"], pole["y2"] - pole["y1"]
    side = max(LAMP_SIDE * w, LAMP_SIDE_MIN * h)
    zx1, zx2, zy1, zy2 = pole["x1"] - side, pole["x2"] + side, pole["y1"] - 0.10 * h, pole["y1"] + LAMP_TOP_FRAC * h
    return any(l["x1"] < zx2 and l["x2"] > zx1 and l["y1"] < zy2 and l["y2"] > zy1 for l in lamps)


def for_photo(img, boxes):
    """features for every pole box of one photo: {n: {"crop": vec, "ctx": vec, "lamp": bool}}"""
    poles = [b for b in boxes if b["cls"] == "pole"]
    lamps = [b for b in boxes if b["cls"] == "lamp_head"]
    if not poles:
        return {}
    e = embed([pole_crop(img, b) for b in poles] + [context_crop(img, b) for b in poles])
    k = len(poles)
    return {b["n"]: {"crop": e[i], "ctx": e[k + i], "lamp": lamp_on(b, lamps)} for i, b in enumerate(poles)}


def vec_text(v):
    """a vector for SQL (cast with ::vector)"""
    return "[" + ",".join(f"{x:.6f}" for x in v) + "]"


def parse_vec(s):
    return np.array([float(x) for x in s.strip("[]").split(",")], np.float32) if s else None
