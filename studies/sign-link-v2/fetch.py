"""Street View Static photos for the review images only (PROTOCOL.md). Hard cap 150 requests, counted in photos_fetched.json.
No metadata, Places or Geocoding call. The key is read from backend/.env and never printed."""
import hashlib
import json
import os
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
LOG = os.path.join(HERE, "photos_fetched.json")
DIR = os.path.join(HERE, "photos")
CAP = 150
PRICE = 0.007

_orig = socket.getaddrinfo
socket.getaddrinfo = lambda h, p, f=0, *a, **k: _orig(h, p, socket.AF_INET, *a, **k)   # IPv4 (D60: IPv6 times out here)


def key():
    for line in open(os.path.join(HERE, "..", "geo-cascadia-app", "backend", ".env"), encoding="utf-8-sig"):
        if line.startswith("GOOGLE_PLACES_SERVER_KEY="):
            return line.split("=", 1)[1].strip().strip('"').strip("'")
    raise SystemExit("no server key")


def name(pano, heading, pitch, fov):
    return hashlib.md5(f"{pano}|{heading}|{pitch}|{fov}".encode()).hexdigest()[:16] + ".jpg"


def log():
    return json.load(open(LOG, encoding="utf-8")) if os.path.exists(LOG) else []


def fetch(pano, heading, pitch, fov):
    """path of the photo, or None if Google does not serve it. Re-uses a photo already fetched."""
    os.makedirs(DIR, exist_ok=True)
    p = os.path.join(DIR, name(pano, heading, pitch, fov))
    if os.path.exists(p):
        return p
    L = log()
    if any(r["pano"] == pano and r["heading"] == heading and r["pitch"] == pitch and r["fov"] == fov for r in L):
        return None                                        # requested before and not served: never ask twice
    if len(L) >= CAP:
        raise SystemExit(f"photo cap {CAP} reached")
    q = urllib.parse.urlencode({"size": "640x640", "pano": pano, "heading": heading, "pitch": pitch, "fov": fov,
                                "return_error_code": "true", "key": key()})
    status = None
    try:
        with urllib.request.urlopen("https://maps.googleapis.com/maps/api/streetview?" + q, timeout=30) as r:
            data = r.read(); status = r.status
        with open(p, "wb") as f:
            f.write(data)
    except urllib.error.HTTPError as e:
        status = e.code
    L.append({"pano": pano, "heading": heading, "pitch": pitch, "fov": fov, "status": status})
    json.dump(L, open(LOG, "w", encoding="utf-8"), indent=0)
    return p if status == 200 else None


if __name__ == "__main__":
    L = log()
    ok = sum(r["status"] == 200 for r in L)
    print(f"requests {len(L)} (photos served {ok}) x ${PRICE} = ${len(L) * PRICE:.3f} list price")
