"""Pole capture routes (field staff only; this module's own access rules and audit actions are registered here):
  POST /pole-capture/detect              the upright photo + the phone's readings -> boxes + each pole's estimated position
                                         (nothing saved: the last result per user waits in memory for Save)
  POST /pole-capture/save                the ticked pole boxes of that result -> one capture + one NEW pole per box
  GET  /pole-capture/poles               my saved poles, newest first
  GET  /pole-capture/poles/{pole_id}     one pole: its photo's boxes, the camera, nearby saved poles
  GET  /pole-capture/captures/{capture_id}  a saved capture with each box's pole id
  GET  /pole-capture/photo/{capture_id}  the saved photo (JPEG) · GET /pole-capture/crop/{pole_id} the pole's crop"""
import io
import json
import threading
import time
import uuid
from typing import List, Optional

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, ValidationError

from .. import audit, auth
from . import detector, positions, store

router = APIRouter(prefix="/pole-capture", tags=["pole-capture"])

# this module's own access rules (deny by default elsewhere): field staff only
_FIELD = auth.Rule(frozenset({auth.F}), why="Only field staff use Pole capture.")
for _m, _p in [("POST", "/detect"), ("POST", "/save"), ("GET", "/poles"), ("GET", "/poles/{pole_id}"),
               ("GET", "/captures/{capture_id}"), ("GET", "/photo/{capture_id}"), ("GET", "/crop/{pole_id}")]:
    auth.POLICY[(_m, "/pole-capture" + _p)] = _FIELD
# the app's normal audit rows: one for the saved photo, one per new pole ("pole saved")
audit.ACTIONS[("POST", "/pole-capture/save")] = ("pole.capture_save", "pole_capture", None)
audit.VERB.update({"pole.capture_save": "saved a pole photo", "pole.save": "saved the new pole"})
audit.ACTION_LABEL.update({"pole.capture_save": "Pole capture: photo saved", "pole.save": "Pole capture: pole saved"})
audit.TRY.update({"pole.capture_save": "tried to save a pole photo"})

MAX_BYTES = 15 * 1024 * 1024
LAST: dict = {}                       # user id -> the last detect result + its photo, in memory only until Save
_last_lock = threading.Lock()


class CaptureMeta(BaseModel):
    """what the phone recorded at the moment of capture; a sensor that was not available is null"""
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lon: Optional[float] = Field(None, ge=-180, le=180)
    accuracy_m: Optional[float] = Field(None, ge=0)
    heading_deg: Optional[float] = Field(None, ge=0, le=360, description="where the back camera points, clockwise from north")
    heading_source: Optional[str] = Field(None, max_length=40, description="deviceorientationabsolute | webkitCompassHeading")
    pitch_deg: Optional[float] = Field(None, ge=-90, le=90, description="the camera's tilt above (+) / below (-) the horizon")
    alpha: Optional[float] = None     # the raw orientation angles
    beta: Optional[float] = None
    gamma: Optional[float] = None
    orientation: Optional[str] = Field(None, pattern="^(upright|sideways|upside_down|unknown)$")
    rotation_deg: Optional[int] = Field(None, description="how far the phone turned the photo to stand upright")
    screen_angle: Optional[int] = None
    captured_at: Optional[str] = Field(None, max_length=40, description="ISO time on the phone")
    width: Optional[int] = Field(None, ge=1, le=20000)
    height: Optional[int] = Field(None, ge=1, le=20000)


def _pool(request):
    D = request.app.state.data
    if not D.db_online or D.pool is None:
        raise HTTPException(503, "The database is not reachable right now. Try again later.")
    return D.pool


@router.post("/detect")
def detect(request: Request, photo: UploadFile = File(...), meta: str = Form("{}")):
    """run the pole detector on one upright photo (CPU): every pole and lamp-head box, and each pole's estimated position"""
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
        img = store.shrink(ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB"))
    except Exception:                                    # noqa: BLE001
        raise HTTPException(422, "That photo could not be read. Take it again.") from None
    try:
        boxes, secs = detector.detect(img)
    except detector.NoModel as e:
        raise HTTPException(503, str(e)) from None
    W, H = img.size
    md = m.model_dump()
    for b in boxes:
        if b["cls"] == "pole":
            b["position"] = positions.place(b, W, H, md)
    hf, vf = positions.fovs(W, H)
    token = uuid.uuid4().hex
    out = {"offline": False, "token": token, "model": detector.MODEL_NAME, "width": W, "height": H,
           "hfov_deg": round(hf, 1), "vfov_deg": round(vf, 1),
           "poles": sum(b["cls"] == "pole" for b in boxes), "lamp_heads": sum(b["cls"] == "lamp_head" for b in boxes),
           "boxes": boxes, "seconds": round(secs, 2), "meta": md}
    with _last_lock:
        LAST[p.id] = {**out, "jpeg": store.jpeg(img)}
    return out


class SaveIn(BaseModel):
    token: str = Field(max_length=64)
    keep: List[int] = Field(default_factory=list, max_length=100, description="the numbers n of the ticked pole boxes")


@router.post("/save")
def save(body: SaveIn, request: Request):
    """save the last photo and one NEW pole per ticked pole box (never merged with another pole)"""
    p = auth.need_principal(request)
    pool = _pool(request)
    with _last_lock:
        last = LAST.get(p.id)
    if not last or last["token"] != body.token:
        raise HTTPException(409, "This photo is no longer waiting to be saved. Take it again.")
    keep = set(body.keep)
    poles = [b for b in last["boxes"] if b["cls"] == "pole" and b["n"] in keep]
    if not poles:
        raise HTTPException(422, "Tick at least one pole to save.")
    from PIL import Image
    img = Image.open(io.BytesIO(last["jpeg"]))
    m, written = last["meta"], []
    pt = lambda lat, lon: (lon, lat) if lat is not None and lon is not None else (None, None)   # noqa: E731
    try:
        with pool.connection() as c, c.transaction():
            code = store.code_of(c, p.corporation_id)
            cx, cy = pt(m.get("lat"), m.get("lon"))
            cid = c.execute(
                """insert into pole_captures (corporation_id, zone_id, user_id, captured_at, geom, gps_accuracy_m, heading_deg,
                       heading_source, pitch_deg, alpha, beta, gamma, orientation, rotation_deg, width, height, hfov_deg,
                       vfov_deg, photo_path, model, detect_seconds)
                   values (%s, %s, %s, %s, case when %s::float8 is null then null else ST_SetSRID(ST_MakePoint(%s, %s), 4326) end,
                           %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, '', %s, %s) returning id""",
                (p.corporation_id, p.zone_id, p.id, m.get("captured_at"), cx, cx, cy, m.get("accuracy_m"), m.get("heading_deg"),
                 m.get("heading_source"), m.get("pitch_deg"), m.get("alpha"), m.get("beta"), m.get("gamma"),
                 m.get("orientation") or "unknown", m.get("rotation_deg"), last["width"], last["height"], last["hfov_deg"],
                 last["vfov_deg"], last["model"], last["seconds"])).fetchone()[0]
            day = time.strftime("%Y-%m")
            rel = store.write(f"{p.corporation_id}/{day}/capture_{cid:06d}.jpg", last["jpeg"])
            written.append(rel)
            c.execute("update pole_captures set photo_path = %s where id = %s", (rel, cid))
            ids = {}
            for b in poles:
                pid, seq = store.next_id(c, code)
                pos = b["position"]
                crel = store.write(f"{p.corporation_id}/{day}/crops/{pid}.jpg", store.jpeg(store.crop(img, b)))
                written.append(crel)
                px, py = pt(pos["lat"], pos["lon"])
                c.execute(
                    """insert into poles (id, corporation_id, code, seq, capture_id, geom, uncertainty_m, distance_m, distance_kind,
                           bearing_deg, direction_kind, conf, x1, y1, x2, y2, crop_path, created_by)
                       values (%s, %s, %s, %s, %s, case when %s::float8 is null then null else ST_SetSRID(ST_MakePoint(%s, %s), 4326) end,
                               %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                    (pid, p.corporation_id, code, seq, cid, px, px, py, pos["uncertainty_m"], pos["distance_m"],
                     pos["distance_kind"] if pos["lat"] is not None else "no_gps", pos["bearing_deg"], pos["direction_kind"],
                     b["conf"], b["x1"], b["y1"], b["x2"], b["y2"], crel, p.id))
                ids[b["n"]] = pid
            for b in last["boxes"]:
                pid = ids.get(b["n"]) if b["cls"] == "pole" else None
                c.execute("""insert into pole_detections (capture_id, cls, n, conf, x1, y1, x2, y2, kept, pole_id)
                             values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                          (cid, b["cls"], b["n"], b["conf"], b["x1"], b["y1"], b["x2"], b["y2"], pid is not None, pid))
    except Exception:
        for rel in written:
            try:
                store.path_of(rel).unlink(missing_ok=True)
            except Exception:                            # noqa: BLE001
                pass
        raise
    with _last_lock:
        if LAST.get(p.id, {}).get("token") == body.token:
            LAST.pop(p.id, None)
    audit.note(request, object_id=str(cid), poles=len(ids), boxes=len(last["boxes"]))
    for b in poles:
        pos = b["position"]
        audit.also(request, action="pole.save", object_type="pole", object_id=ids[b["n"]], capture=cid,
                   conf=b["conf"], distance_m=pos["distance_m"], distance_kind=pos["distance_kind"])
    with pool.connection() as c:
        return {"offline": False, **_capture(c, cid, p)}


def _capture(c, cid, p):
    r = c.execute("""select id, corporation_id, user_id, captured_at, saved_at, ST_Y(geom), ST_X(geom), gps_accuracy_m,
                            heading_deg, pitch_deg, orientation, rotation_deg, width, height, hfov_deg, vfov_deg
                     from pole_captures where id = %s""", (cid,)).fetchone()
    if not r or r[1] != p.corporation_id:
        raise HTTPException(404, "That pole photo was not found.")
    boxes = c.execute("""select d.cls, d.n, d.conf, d.x1, d.y1, d.x2, d.y2, d.kept, d.pole_id, ST_Y(o.geom), ST_X(o.geom),
                                o.distance_m, o.distance_kind, o.uncertainty_m, o.bearing_deg, o.direction_kind
                         from pole_detections d left join poles o on o.id = d.pole_id
                         where d.capture_id = %s order by d.cls desc, d.n""", (cid,)).fetchall()
    return {"capture": {"id": r[0], "mine": r[2] == p.id, "captured_at": _iso(r[3]), "saved_at": _iso(r[4]), "lat": r[5], "lon": r[6],
                        "accuracy_m": r[7], "heading_deg": r[8], "pitch_deg": r[9], "orientation": r[10], "rotation_deg": r[11],
                        "width": r[12], "height": r[13], "hfov_deg": r[14], "vfov_deg": r[15]},
            "boxes": [{"cls": b[0], "n": b[1], "conf": b[2], "x1": b[3], "y1": b[4], "x2": b[5], "y2": b[6], "kept": b[7],
                       "pole_id": b[8], "lat": b[9], "lon": b[10], "distance_m": b[11], "distance_kind": b[12],
                       "uncertainty_m": b[13], "bearing_deg": b[14], "direction_kind": b[15]} for b in boxes]}


def _iso(t):
    return t.isoformat() if t else None


@router.get("/captures/{capture_id}")
def capture(capture_id: int, request: Request):
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        return {"offline": False, **_capture(c, capture_id, p)}


@router.get("/poles")
def my_poles(request: Request):
    """the poles this officer saved, newest first"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        rows = c.execute("""select id, created_at, conf, distance_m, distance_kind, uncertainty_m, direction_kind, capture_id
                            from poles where created_by = %s order by created_at desc, seq desc limit 300""", (p.id,)).fetchall()
    return {"offline": False, "poles": [{"id": r[0], "created_at": _iso(r[1]), "conf": r[2], "distance_m": r[3], "distance_kind": r[4],
                                         "uncertainty_m": r[5], "direction_kind": r[6], "capture_id": r[7]} for r in rows]}


@router.get("/poles/{pole_id}")
def pole(pole_id: str, request: Request):
    """one pole: where it is (and how sure), the photo's boxes with their pole ids, the camera, other saved poles nearby"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        r = c.execute("""select id, corporation_id, capture_id, ST_Y(geom), ST_X(geom), uncertainty_m, distance_m, distance_kind,
                                bearing_deg, direction_kind, conf, created_at, created_by
                         from poles where id = %s""", (pole_id,)).fetchone()
        if not r or r[1] != p.corporation_id:
            raise HTTPException(404, "That pole was not found.")
        cap = _capture(c, r[2], p)
        near = []
        if r[3] is not None:
            near = c.execute("""select id, ST_Y(geom), ST_X(geom), uncertainty_m from poles
                                where corporation_id = %s and id <> %s and geom is not null
                                  and ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography, 150)
                                order by geom <-> ST_SetSRID(ST_MakePoint(%s, %s), 4326) limit 30""",
                             (p.corporation_id, pole_id, r[4], r[3], r[4], r[3])).fetchall()
    return {"offline": False, "pole": {"id": r[0], "capture_id": r[2], "lat": r[3], "lon": r[4], "uncertainty_m": r[5],
                                       "distance_m": r[6], "distance_kind": r[7], "bearing_deg": r[8], "direction_kind": r[9],
                                       "conf": r[10], "created_at": _iso(r[11]), "mine": r[12] == p.id},
            **cap, "nearby": [{"id": n[0], "lat": n[1], "lon": n[2], "uncertainty_m": n[3]} for n in near]}


def _file(rel):
    try:
        f = store.path_of(rel)
    except ValueError:
        raise HTTPException(404, "Not found.") from None
    if not f.is_file():
        raise HTTPException(404, "The photo file is missing.")
    return FileResponse(f, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})


@router.get("/photo/{capture_id}")
def photo(capture_id: int, request: Request):
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        r = c.execute("select corporation_id, photo_path from pole_captures where id = %s", (capture_id,)).fetchone()
    if not r or r[0] != p.corporation_id:
        raise HTTPException(404, "That pole photo was not found.")
    return _file(r[1])


@router.get("/crop/{pole_id}")
def crop(pole_id: str, request: Request):
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        r = c.execute("select corporation_id, crop_path from poles where id = %s", (pole_id,)).fetchone()
    if not r or r[0] != p.corporation_id or not r[1]:
        raise HTTPException(404, "That pole was not found.")
    return _file(r[1])
