"""POST /pole-capture/detect: the phone's photo + what the phone measured at the shutter -> the poles and lamp heads in it.
Nothing is written to the database (Part 1); the last result per user stays in memory (LAST)."""
import io
import json
import threading
import time
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field, ValidationError

from .. import auth
from . import detector

router = APIRouter(prefix="/pole-capture", tags=["pole-capture"])

# this module's own access rule (deny by default elsewhere): field staff only
auth.POLICY[("POST", "/pole-capture/detect")] = auth.Rule(frozenset({auth.F}), why="Only field staff use Pole capture.")

MAX_BYTES = 15 * 1024 * 1024
LAST: dict = {}                       # user id -> the last result (no photo), in memory only
_last_lock = threading.Lock()


class CaptureMeta(BaseModel):
    """what the phone recorded at the moment of capture; a sensor that was not available is null"""
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lon: Optional[float] = Field(None, ge=-180, le=180)
    accuracy_m: Optional[float] = Field(None, ge=0)
    heading_deg: Optional[float] = Field(None, ge=0, le=360, description="where the camera points, clockwise from north")
    heading_source: Optional[str] = Field(None, max_length=40, description="deviceorientationabsolute | webkitCompassHeading")
    pitch_deg: Optional[float] = Field(None, ge=-90, le=90, description="the camera's tilt above (+) / below (-) the horizon")
    alpha: Optional[float] = None     # the raw orientation angles, for Part 2
    beta: Optional[float] = None
    gamma: Optional[float] = None
    captured_at: Optional[str] = Field(None, max_length=40, description="ISO time on the phone")
    width: Optional[int] = Field(None, ge=1, le=20000)
    height: Optional[int] = Field(None, ge=1, le=20000)


@router.post("/detect")
def detect(request: Request, photo: UploadFile = File(...), meta: str = Form("{}")):
    """run the pole detector on one photo (CPU); returns every pole and lamp-head box (class, confidence, pixels)"""
    p = auth.need_principal(request)
    try:
        m = CaptureMeta(**json.loads(meta or "{}"))
    except (ValueError, ValidationError):
        raise HTTPException(422, "The phone's readings were not understood. Take the photo again.") from None
    data = photo.file.read(MAX_BYTES + 1)
    if not data:
        raise HTTPException(422, "No photo arrived. Take the photo again.")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "The photo is too large.")
    from PIL import Image, ImageOps
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    except Exception:                                    # noqa: BLE001
        raise HTTPException(422, "That photo could not be read. Take it again.") from None
    try:
        boxes, secs = detector.detect(img)
    except detector.NoModel as e:
        raise HTTPException(503, str(e)) from None
    W, H = img.size
    poles = sum(b["cls"] == "pole" for b in boxes)
    out = {"offline": False, "model": detector.MODEL_NAME, "width": W, "height": H,
           "poles": poles, "lamp_heads": sum(b["cls"] == "lamp_head" for b in boxes),
           "boxes": boxes, "seconds": round(secs, 2), "meta": m.model_dump(),
           "received_at": time.strftime("%Y-%m-%dT%H:%M:%S%z")}
    with _last_lock:
        LAST[p.id] = out
    return out
