"""Pole capture storage: the photo and crops as JPEG files outside git (POLE_PHOTOS_DIR, default
<projects - Copy>/pole-capture-photos), the rows in pole_captures / pole_detections / poles (migration 040).
Every ticked pole box becomes a NEW pole with its own id POLE-<CODE>-<6 digits> (running number per corporation code)."""
import io
import os
from pathlib import Path

from .detector import REPO

PHOTOS = Path(os.environ.get("POLE_PHOTOS_DIR") or REPO.parent / "pole-capture-photos")
MAX_PX = 1600
JPEG_Q = 82
CROP_MAX_PX = 480
# corporation city -> the code in a pole id (POLE-CBE-000001)
CODES = {"coimbatore": "CBE", "trichy": "TRY", "tiruppur": "TUP", "madurai": "MDU", "salem": "SLM", "hosur": "HSR"}


def code_of(c, corporation_id):
    row = c.execute("select city from corporations where id = %s", (corporation_id,)).fetchone()
    city = (row[0] if row else "") or corporation_id
    return CODES.get(city) or "".join(ch for ch in city.upper() if ch.isalpha())[:3] or "GEN"


def shrink(img, max_px=MAX_PX):
    """the photo at most max_px on its long side"""
    w, h = img.size
    k = min(1.0, max_px / max(w, h))
    return img if k >= 1 else img.resize((round(w * k), round(h * k)))


def jpeg(img, q=JPEG_Q):
    b = io.BytesIO()
    img.save(b, "JPEG", quality=q, optimize=True)
    return b.getvalue()


def crop(img, box):
    w, h = img.size
    px, py = (box["x2"] - box["x1"]) * 0.15 + 8, (box["y2"] - box["y1"]) * 0.05 + 8
    c = img.crop((max(0, int(box["x1"] - px)), max(0, int(box["y1"] - py)), min(w, int(box["x2"] + px)), min(h, int(box["y2"] + py))))
    return shrink(c, CROP_MAX_PX)


def write(rel, data):
    p = PHOTOS / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".part")
    tmp.write_bytes(data)
    os.replace(tmp, p)
    return rel.replace("\\", "/")


def path_of(rel):
    p = (PHOTOS / rel).resolve()
    if PHOTOS.resolve() not in p.parents:
        raise ValueError("outside the photo folder")
    return p


def next_id(c, code):
    n = c.execute("""insert into pole_counters (code, last) values (%s, 1)
                     on conflict (code) do update set last = pole_counters.last + 1 returning last""", (code,)).fetchone()[0]
    return f"POLE-{code}-{n:06d}", n
