"""D84: the proof-of-visit photo check, run LOCALLY (no cloud AI): how alike are the field officer's photo and the
building's Street View view? CLIP image embeddings (the same model as the pipeline's local building-use router,
geo_cascadia.localuse.CLIP_NAME, openai/clip-vit-base-patch32), cosine similarity.

Runs in a SEPARATE venv with torch + transformers (the API's venv stays light; the same pattern as tools/detect_photos.py):

    <detector venv>\\Scripts\\python tools\\clip_check.py  < request.json  > answer.json

request = {"photo_b64": "<the officer's JPEG>", "views": [{"pano_id", "heading", "pitch", "fov"}, ...] (at most 3),
           "location": {"lat", "lon"} | null (used when no view is stored: the nearest outdoor panorama, aimed at it)}
answer  = {"status": "ok", "similarity": 0.83, "views_compared": 2, "photos_fetched": 2}
        | {"status": "no_street_photo" | "error", "message": "...", "photos_fetched": n}

Street View photos are fetched from the Street View Static API with GOOGLE_PLACES_SERVER_KEY (backend/.env), held in
memory only, never written to disk, and dropped when the answer is printed. Nothing is cached.
"""
import base64
import io
import json
import math
import os
import socket
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))
MAX_VIEWS = 3
SV = "https://maps.googleapis.com/maps/api/streetview"


def _key():
    k = os.environ.get("GOOGLE_PLACES_SERVER_KEY")
    if k:
        return k
    try:
        with open(os.path.join(ROOT, "backend", ".env"), encoding="utf-8") as f:
            for line in f:
                if line.strip().startswith("GOOGLE_PLACES_SERVER_KEY="):
                    return line.split("=", 1)[1].strip().strip('"').strip("'")
    except OSError:
        pass
    return None


def bearing(a_lat, a_lon, b_lat, b_lon):
    """degrees from a to b (0 = north)"""
    p1, p2, dl = math.radians(a_lat), math.radians(b_lat), math.radians(b_lon - a_lon)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def views_for_location(requests, key, lat, lon):
    """the nearest outdoor panorama within 60 m, aimed at the point"""
    r = requests.get(f"{SV}/metadata", params={"location": f"{lat},{lon}", "radius": 60, "source": "outdoor", "key": key},
                     timeout=20)
    m = r.json() if r.status_code == 200 else {}
    if m.get("status") != "OK" or not m.get("location"):
        return []
    loc = m["location"]
    return [{"pano_id": m["pano_id"], "heading": bearing(loc["lat"], loc["lng"], lat, lon), "pitch": 8, "fov": 80}]


def answer(out):
    sys.stdout.write(json.dumps(out))
    sys.stdout.flush()


def main():
    req = json.loads(sys.stdin.read() or "{}")
    import requests
    import urllib3.util.connection as uc
    uc.allowed_gai_family = lambda: socket.AF_INET          # IPv6 routes to Google time out on the laptop (D60)
    key = _key()
    if not key:
        return answer({"status": "error", "message": "GOOGLE_PLACES_SERVER_KEY is not set", "photos_fetched": 0})
    from PIL import Image
    officer = Image.open(io.BytesIO(base64.b64decode(req["photo_b64"]))).convert("RGB")
    views = [v for v in (req.get("views") or []) if v.get("pano_id")][:MAX_VIEWS]
    if not views and req.get("location"):
        try:
            views = views_for_location(requests, key, req["location"]["lat"], req["location"]["lon"])
        except requests.RequestException:
            views = []
    street, fetched = [], 0
    for v in views:
        params = {"size": "640x640", "pano": v["pano_id"], "heading": float(v.get("heading") or 0) % 360,
                  "pitch": v.get("pitch") or 0, "fov": v.get("fov") or 90, "return_error_code": "true", "key": key}
        try:
            r = requests.get(SV, params=params, timeout=30)
        except requests.RequestException:
            continue
        fetched += 1
        if r.status_code == 200:
            street.append(Image.open(io.BytesIO(r.content)).convert("RGB"))       # in memory only
        del r
    if not street:
        return answer({"status": "no_street_photo", "message": "No Street View photo of this building could be fetched.",
                       "photos_fetched": fetched})
    import torch
    from transformers import CLIPModel, CLIPProcessor
    from geo_cascadia.localuse import CLIP_NAME, feature_tensor
    torch.set_num_threads(2)                                  # 8 GB laptop: stay gentle next to the API and the browser
    m = CLIPModel.from_pretrained(CLIP_NAME).eval()
    p = CLIPProcessor.from_pretrained(CLIP_NAME)
    with torch.no_grad():
        f = feature_tensor(m.get_image_features(**p(images=[officer, *street], return_tensors="pt")), "image",
                           getattr(m.config, "projection_dim", None))
        f = torch.nn.functional.normalize(f, dim=-1)
        sims = (f[1:] @ f[0]).tolist()
    del street, officer
    answer({"status": "ok", "similarity": round(max(sims), 4), "views_compared": len(sims), "photos_fetched": fetched})


if __name__ == "__main__":
    try:
        main()
    except Exception as e:                                    # noqa: BLE001 - one plain answer, never a traceback to the API
        answer({"status": "error", "message": f"{type(e).__name__}: {str(e)[:200]}", "photos_fetched": 0})
