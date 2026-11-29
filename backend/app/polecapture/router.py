"""Pole capture routes (field staff only; this module's own access rules and audit actions are registered here):
  POST /pole-capture/detect                 the upright photo + the phone's readings -> boxes, each pole's estimated
                                            position, and (Part 3) whether it is a saved pole: QR / Same as / ask / New.
                                            Nothing is saved: the result waits in memory (per user) for Save.
  POST /pole-capture/save                   the officer's decisions -> ONE transaction: the capture, every box, new poles
                                            or links to saved ones, a comparison per matched pole (or "not found")
  GET  /pole-capture/poles                  my saved poles (not deleted), newest first, with the last check
  GET  /pole-capture/poles/{pole_id}        one pole: photo boxes, history, latest comparison, nearby saved poles
  POST /pole-capture/poles/{pole_id}/delete soft delete (the officer who saved it)
  GET  /pole-capture/captures/{capture_id}  a saved capture with each box's decision and pole id
  GET  /pole-capture/photo/{capture_id} · /crop/{pole_id} · /qr/{pole_id}   images (JPEG / PNG)"""
import io
import json
import threading
import time
import uuid
from typing import List, Literal, Optional

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field, ValidationError

from .. import audit, auth
from . import detector, features, geometry, match, positions, qr, store

router = APIRouter(prefix="/pole-capture", tags=["pole-capture"])

# this module's own access rules (deny by default elsewhere): field staff only
_FIELD = auth.Rule(frozenset({auth.F}), why="Only field staff use Pole capture.")
for _m, _p in [("POST", "/detect"), ("POST", "/mark"), ("POST", "/save"), ("GET", "/poles"), ("GET", "/poles/{pole_id}"),
               ("POST", "/poles/{pole_id}/delete"), ("GET", "/captures/{capture_id}"), ("GET", "/photo/{capture_id}"),
               ("GET", "/crop/{pole_id}"), ("GET", "/qr/{pole_id}")]:
    auth.POLICY[(_m, "/pole-capture" + _p)] = _FIELD
# the app's normal audit rows: the saved photo; one per new pole, matched pole, pole not found; a deleted pole
audit.ACTIONS[("POST", "/pole-capture/save")] = ("pole.capture_save", "pole_capture", None)
audit.ACTIONS[("POST", "/pole-capture/poles/{pole_id}/delete")] = ("pole.delete", "pole", "pole_id")
audit.VERB.update({"pole.capture_save": "saved a pole photo", "pole.save": "saved the new pole",
                   "pole.match": "photographed again the saved pole", "pole.not_found": "did not find the pole",
                   "pole.delete": "deleted the pole"})
audit.ACTION_LABEL.update({"pole.capture_save": "Pole capture: photo saved", "pole.save": "Pole capture: pole saved",
                           "pole.match": "Pole capture: pole matched", "pole.not_found": "Pole capture: pole not found",
                           "pole.delete": "Pole capture: pole deleted"})
audit.TRY.update({"pole.capture_save": "tried to save a pole photo", "pole.delete": "tried to delete the pole"})

MAX_BYTES = 15 * 1024 * 1024
LAST: dict = {}                       # user id -> the last detect result + its photo and features, in memory until Save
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
    zoom: Optional[float] = Field(None, ge=1, le=20, description="the zoom the photo was taken at (camera zoom or the digital centre crop)")
    zoom_kind: Optional[str] = Field(None, pattern="^(camera|digital)$")
    captured_at: Optional[str] = Field(None, max_length=40, description="ISO time on the phone")
    width: Optional[int] = Field(None, ge=1, le=20000)
    height: Optional[int] = Field(None, ge=1, le=20000)


def _pool(request):
    D = request.app.state.data
    if not D.db_online or D.pool is None:
        raise HTTPException(503, "The database is not reachable right now. Try again later.")
    return D.pool


def _iso(t):
    return t.isoformat() if t else None


# photos and crops: every file has its own random name (never reused, also after a reset); the app asks for it with that
# name as ?v=, so an address never shows another image, and nothing is kept in the browser's cache
NO_CACHE = {"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0", "Pragma": "no-cache"}


def _v(path):
    """the unique key of a stored photo / crop file (its random file name)"""
    return path.rsplit("/", 1)[-1].rsplit(".", 1)[0] if path else None


# ------------------------------------------------------------------------------------------------ back-fill
def backfill(c, corp):
    """features (and position) for saved pole photos that have none yet, from the stored photo (else the stored crop:
    pole vector only, the context needs the photo). Cheap when there is nothing to do."""
    rows = c.execute("""select d.id, d.capture_id, d.n, d.x1, d.y1, d.x2, d.y2, c.photo_path, d.pole_id, p.crop_path
                        from pole_detections d join pole_captures c on c.id = d.capture_id join poles p on p.id = d.pole_id
                        where c.corporation_id = %s and d.cls = 'pole' and d.crop_emb is null and p.deleted_at is null""",
                     (corp,)).fetchall()
    if not rows:
        return 0
    from PIL import Image
    done = 0
    for cap in sorted({r[1] for r in rows}):
        mine = [r for r in rows if r[1] == cap]
        try:
            img = Image.open(store.path_of(mine[0][7])).convert("RGB")
        except Exception:                                           # noqa: BLE001 — photo missing: the crop, if any
            img = None
        if img is None:
            for r in mine:
                try:
                    v = features.embed([Image.open(store.path_of(r[9])).convert("RGB")])[0]
                except Exception:                                   # noqa: BLE001
                    continue
                c.execute("update pole_detections set crop_emb = %s::vector, emb_model = %s, order_lr = n where id = %s",
                          (features.vec_text(v), features.version() + " (crop only)", r[0]))
            continue
        lamps = [dict(zip(("x1", "y1", "x2", "y2"), x)) for x in c.execute(
            "select x1, y1, x2, y2 from pole_detections where capture_id = %s and cls = 'lamp_head'", (cap,)).fetchall()]
        boxes = [{"cls": "pole", "n": r[2], "x1": r[3], "y1": r[4], "x2": r[5], "y2": r[6]} for r in mine] + \
                [{"cls": "lamp_head", "n": 0, **l} for l in lamps]
        fs = features.for_photo(img, boxes)
        for r in mine:
            f = fs[r[2]]
            c.execute("""update pole_detections d set crop_emb = %s::vector, ctx_emb = %s::vector, lamp = %s, emb_model = %s,
                             order_lr = d.n, decision = coalesce(d.decision, 'new'), decided_by = coalesce(d.decided_by, 'officer'),
                             geom = coalesce(d.geom, p.geom), uncertainty_m = coalesce(d.uncertainty_m, p.uncertainty_m),
                             distance_m = coalesce(d.distance_m, p.distance_m), distance_kind = coalesce(d.distance_kind, p.distance_kind),
                             bearing_deg = coalesce(d.bearing_deg, p.bearing_deg)
                         from poles p where d.id = %s and p.id = d.pole_id""",
                      (features.vec_text(f["crop"]), features.vec_text(f["ctx"]), f["lamp"], features.version(), r[0]))
            done += 1
    return done


# ------------------------------------------------------------------------------------------------ detect
@router.post("/detect")
def detect(request: Request, photo: UploadFile = File(...), meta: str = Form("{}"), recheck: Optional[str] = Form(None)):
    """the detector on one upright photo (CPU): every pole and lamp-head box, each pole's estimated position, and whether
    it is a saved pole (QR, Same as, ask) or a new one. `recheck`: the pole being re-checked."""
    p = auth.need_principal(request)
    pool = _pool(request)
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
    return _analyse(p, pool, img, boxes, secs, m.model_dump(), recheck)


def _analyse(p, pool, img, boxes, secs, md, recheck):
    """everything after the detector (also for a pole the officer marked by hand): each pole's position, its features,
    QR, matching to saved poles, the re-check; the result waits in memory (LAST) for Save"""
    W, H = img.size
    for b in boxes:
        if b["cls"] == "pole":
            b["position"] = positions.place(b, W, H, md)
    t = time.perf_counter()
    feats = features.for_photo(img, boxes)
    poles = [b for b in boxes if b["cls"] == "pole"]
    with pool.connection() as c:
        if recheck:
            row = c.execute("select corporation_id, deleted_at from poles where id = %s", (recheck,)).fetchone()
            if not row or row[0] != p.corporation_id or row[1] is not None:
                raise HTTPException(404, "That pole was not found.")
        backfill(c, p.corporation_id)
        found = qr.find(img)
        valid = {r[0] for r in c.execute("select id from poles where id = any(%s) and corporation_id = %s and deleted_at is null",
                                          ([f[0] for f in found], p.corporation_id)).fetchall()} if found else set()
        qr_hits = qr.assign([f for f in found if f[0] in valid], poles)
        decisions = match.run(c, p.corporation_id, boxes, feats, md.get("heading_deg"), qr_hits, target=recheck, img=img)
        ids = sorted({o["pole_id"] for d in decisions.values() for o in d["options"]})
        crop_v = {r[0]: _v(r[1]) for r in c.execute("select id, crop_path from poles where id = any(%s)", (ids,)).fetchall()} if ids else {}
    rc = None
    if recheck:                                          # the box that best matches THIS pole (QR first)
        hit = next((n for n, pid in qr_hits.items() if pid == recheck), None)
        angle = False
        if hit is None:
            # found = a box with enough inliers OR a shown score >= 50 for THIS pole (location alone does not count);
            # "Pole not found here" only with no pole box, or score < 50 AND inliers < 20
            best = max(((o["img"], n, o["inliers"]) for n, d in decisions.items() for o in d["options"]
                        if o["pole_id"] == recheck and (o["inliers"] >= match.INL_NOT_FOUND or o["similarity"] >= match.ASK_SCORE)), default=None)
            hit = best[1] if best else None
            angle = bool(best) and best[2] < match.INL_NOT_FOUND
        rc = {"pole_id": recheck, "found": hit is not None, "n": hit}
        if hit is not None and decisions[hit]["kind"] != "qr":
            decisions[hit] = {**decisions[hit], "kind": "recheck", "pole_id": recheck, "was": decisions[hit]["kind"],
                              **({"reason": "different_angle"} if angle else {})}
    for b in poles:
        d = decisions[b["n"]]
        b["lamp"] = bool(feats[b["n"]]["lamp"])
        b["decision"] = {**d, "options": [{**{k: v for k, v in o.items() if k != "det"}, "crop_v": crop_v.get(o["pole_id"])} for o in d["options"]]}
    token = uuid.uuid4().hex
    hf, vf = positions.fovs(W, H, md.get("zoom"))
    out = {"offline": False, "token": token, "model": detector.MODEL_NAME, "width": W, "height": H,
           "hfov_deg": round(hf, 1), "vfov_deg": round(vf, 1),
           "poles": len(poles), "lamp_heads": sum(b["cls"] == "lamp_head" for b in boxes),
           "boxes": boxes, "seconds": round(secs, 2), "match_seconds": round(time.perf_counter() - t, 2),
           "meta": md, "recheck": rc, "qr": [{"pole_id": pid, "n": n} for n, pid in qr_hits.items()]}
    with _last_lock:
        LAST[p.id] = {**out, "jpeg": store.jpeg(img), "feats": feats, "decisions": decisions}
    return out


class MarkIn(BaseModel):
    token: str = Field(max_length=64)
    x1: float
    y1: float
    x2: float
    y2: float


MIN_MARK_PX = 8


@router.post("/mark")
def mark(body: MarkIn, request: Request):
    """the officer drags a box over a pole the detector missed (pixels of the photo the result shows): it is added as a
    pole box "marked by officer" (no confidence: manual) and the photo is analysed again like any other (positions,
    matching to saved poles); a new result (new token) replaces the old one"""
    p = auth.need_principal(request)
    pool = _pool(request)
    with _last_lock:
        last = LAST.get(p.id)
    if not last or last["token"] != body.token:
        raise HTTPException(409, "This photo is no longer waiting to be saved. Take it again.")
    from PIL import Image
    img = Image.open(io.BytesIO(last["jpeg"])).convert("RGB")
    W, H = img.size
    x1, x2 = sorted((max(0.0, min(W, body.x1)), max(0.0, min(W, body.x2))))
    y1, y2 = sorted((max(0.0, min(H, body.y1)), max(0.0, min(H, body.y2))))
    if x2 - x1 < MIN_MARK_PX or y2 - y1 < MIN_MARK_PX:
        raise HTTPException(422, "Draw a bigger box over the pole.")
    keep = ("cls", "conf", "x1", "y1", "x2", "y2", "low", "manual")
    boxes = [{k: b[k] for k in keep if k in b} for b in last["boxes"]]
    boxes.append({"cls": "pole", "conf": 0.0, "x1": round(x1, 1), "y1": round(y1, 1), "x2": round(x2, 1), "y2": round(y2, 1),
                  "low": False, "manual": True})
    detector.number(boxes)
    rc = last.get("recheck")
    return _analyse(p, pool, img, boxes, last["seconds"], last["meta"], rc["pole_id"] if rc else None)


# ------------------------------------------------------------------------------------------------ save
class Item(BaseModel):
    n: int
    choice: Literal["new", "match"]
    pole_id: Optional[str] = Field(None, max_length=40)


class SaveIn(BaseModel):
    token: str = Field(max_length=64)
    items: List[Item] = Field(default_factory=list, max_length=100, description="the ticked pole boxes and what each is")
    not_found: bool = Field(False, description="re-check: the pole was not found in this photo")


@router.post("/save")
def save(body: SaveIn, request: Request):
    """ONE transaction (all or nothing): the photo, every box, a NEW pole (new id) or a link to a saved pole per ticked
    box, the decision and its scores, a comparison per matched pole, or the re-checked pole "not found"."""
    p = auth.need_principal(request)
    pool = _pool(request)
    with _last_lock:
        last = LAST.get(p.id)
    if not last or last["token"] != body.token:
        raise HTTPException(409, "This photo is no longer waiting to be saved. Take it again.")
    poles = {b["n"]: b for b in last["boxes"] if b["cls"] == "pole"}
    rc = last.get("recheck")
    items = {}
    for it in body.items:
        if it.n not in poles or it.n in items:
            raise HTTPException(422, "A box was not understood. Take the photo again.")
        items[it.n] = it
    if body.not_found and (not rc or any(i.choice == "match" and i.pole_id == rc["pole_id"] for i in items.values())):
        raise HTTPException(422, "“Not found” is only for the pole being re-checked.")
    if not items and not body.not_found:
        raise HTTPException(422, "Tick at least one pole to save.")
    chosen = [i.pole_id for i in items.values() if i.choice == "match"]
    if any(not x for x in chosen):
        raise HTTPException(422, "Choose which saved pole it is, or New pole.")
    if len(chosen) != len(set(chosen)):
        raise HTTPException(422, "Two boxes can't be the same pole. Change one of them.")
    for it in items.values():                        # a box may only become a pole it was offered (or its QR / re-check)
        if it.choice == "match":
            d = last["decisions"][it.n]
            allowed = {o["pole_id"] for o in d["options"]} | ({d["pole_id"]} if d.get("pole_id") else set())
            if it.pole_id not in allowed:
                raise HTTPException(422, f"{it.pole_id} was not one of the choices for this box.")
    from PIL import Image
    img = Image.open(io.BytesIO(last["jpeg"]))
    m, written = last["meta"], []
    xy = lambda pos: (pos["lon"], pos["lat"]) if pos and pos.get("lat") is not None else (None, None)   # noqa: E731
    pt_sql = "case when %s::float8 is null then null else ST_SetSRID(ST_MakePoint(%s, %s), 4326) end"
    new_ids, matched, compared = {}, {}, {}
    try:
        with pool.connection() as c, c.transaction():
            if chosen:
                ok = {r[0] for r in c.execute("""select id from poles where id = any(%s) and corporation_id = %s and deleted_at is null
                                                 for update""", (chosen, p.corporation_id)).fetchall()}
                if set(chosen) - ok:
                    raise HTTPException(409, f"{', '.join(sorted(set(chosen) - ok))} is no longer a saved pole. Take the photo again.")
            prev = match.observations(c, set(chosen) | ({rc["pole_id"]} if rc else set()))   # before this photo is added
            code = store.code_of(c, p.corporation_id)
            cx, cy = xy(m)
            cid = c.execute(
                f"""insert into pole_captures (corporation_id, zone_id, user_id, captured_at, geom, gps_accuracy_m, heading_deg,
                       heading_source, pitch_deg, alpha, beta, gamma, orientation, rotation_deg, width, height, hfov_deg,
                       vfov_deg, photo_path, model, detect_seconds, kind, recheck_pole_id, zoom, zoom_kind)
                   values (%s, %s, %s, %s, {pt_sql}, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, '', %s, %s, %s, %s, %s, %s)
                   returning id""",
                (p.corporation_id, p.zone_id, p.id, m.get("captured_at"), cx, cx, cy, m.get("accuracy_m"), m.get("heading_deg"),
                 m.get("heading_source"), m.get("pitch_deg"), m.get("alpha"), m.get("beta"), m.get("gamma"),
                 m.get("orientation") or "unknown", m.get("rotation_deg"), last["width"], last["height"], last["hfov_deg"],
                 last["vfov_deg"], last["model"], last["seconds"], "recheck" if rc else "capture",
                 rc["pole_id"] if rc else None, m.get("zoom") or 1.0, m.get("zoom_kind"))).fetchone()[0]
            day = time.strftime("%Y-%m")
            rel = store.write(f"{p.corporation_id}/{day}/capture_{cid:06d}_{uuid.uuid4().hex[:16]}.jpg", last["jpeg"])   # never reused
            written.append(rel)
            c.execute("update pole_captures set photo_path = %s where id = %s", (rel, cid))
            for n, it in sorted(items.items()):
                b, pos = poles[n], poles[n]["position"]
                if it.choice == "new":
                    pid, seq = store.next_id(c, code)
                    crel = store.write(f"{p.corporation_id}/{day}/crops/{pid}_{uuid.uuid4().hex[:16]}.jpg", store.jpeg(store.crop(img, b)))
                    written.append(crel)
                    px, py = xy(pos)
                    c.execute(
                        f"""insert into poles (id, corporation_id, code, seq, capture_id, geom, uncertainty_m, distance_m, distance_kind,
                               bearing_deg, direction_kind, conf, x1, y1, x2, y2, crop_path, created_by, last_checked_at, manual)
                           values (%s, %s, %s, %s, %s, {pt_sql}, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, now(), %s)""",
                        (pid, p.corporation_id, code, seq, cid, px, px, py, pos["uncertainty_m"], pos["distance_m"],
                         pos["distance_kind"] if pos["lat"] is not None else "no_gps", pos["bearing_deg"], pos["direction_kind"],
                         b["conf"], b["x1"], b["y1"], b["x2"], b["y2"], crel, p.id, bool(b.get("manual"))))
                    new_ids[n] = pid
                else:
                    matched[n] = it.pole_id
            det_ids = {}
            for b in last["boxes"]:
                n = b["n"]
                pole = b["cls"] == "pole"
                pid = (new_ids.get(n) or matched.get(n)) if pole else None
                d = last["decisions"].get(n) if pole else None
                f = last["feats"].get(n) if pole else None
                it = items.get(n) if pole else None
                auto_kind = d.get("was", d["kind"]) if d else None          # what the matcher said (a re-check keeps it)
                if it is None:
                    decision, by = ("none" if pole else None), None
                elif d["kind"] == "qr" and it.choice == "match" and it.pole_id == d["pole_id"]:
                    decision, by = "match", "qr"
                elif (d["kind"] in ("strong", "recheck") and it.choice == "match" and it.pole_id == d["pole_id"]) or (d["kind"] == "new" and it.choice == "new"):
                    decision, by = it.choice, "auto"
                else:
                    decision, by = it.choice, "officer"
                opt = next((o for o in (d["options"] if d else []) if o["pole_id"] == pid), None)
                pos = b.get("position") or {}
                px, py = xy(pos)
                det_ids[n if pole else (n, b["cls"])] = c.execute(
                    f"""insert into pole_detections (capture_id, cls, n, conf, x1, y1, x2, y2, kept, pole_id, crop_emb, ctx_emb, emb_model,
                           lamp, order_lr, geom, uncertainty_m, distance_m, distance_kind, bearing_deg, decision, decided_by, auto_kind,
                           score, scores, manual)
                       values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::vector, %s::vector, %s, %s, %s, {pt_sql}, %s, %s, %s, %s,
                               %s, %s, %s, %s, %s, %s) returning id""",
                    (cid, b["cls"], n, b["conf"], b["x1"], b["y1"], b["x2"], b["y2"], pid is not None, pid,
                     features.vec_text(f["crop"]) if f else None, features.vec_text(f["ctx"]) if f else None,
                     features.version() if f else None, f["lamp"] if f else None, n if pole else None, px, px, py,
                     pos.get("uncertainty_m"), pos.get("distance_m"), pos.get("distance_kind"), pos.get("bearing_deg"),
                     decision, by, auto_kind, opt["img"] if opt else None,
                     json.dumps({"auto": auto_kind, "reason": d.get("reason"), "options": [{k: v for k, v in o.items() if k != "det"} for o in d["options"]]}) if d else None,
                     bool(b.get("manual")))
                ).fetchone()[0]
            photos = geometry.Photos()
            for n, pid in matched.items():                       # compare with the pole's previous photo (+ the place check)
                before = (prev.get(pid) or [None])[0]
                if before is None:
                    continue
                kp_n = geometry.keypoints(img.convert("RGB"), poles[n])     # the most inliers with ANY saved photo of it
                inl = max((match.geo_inliers(kp_n, o, photos) for o in prev.get(pid) or [] if o.get("photo")), default=None)
                cmp_ = match.compare(last["feats"][n], before, inl)
                c.execute("""insert into pole_comparisons (pole_id, capture_id, detection_id, prev_detection_id, crop_sim, ctx_sim,
                                 lamp_before, lamp_now, score, verdict, reasons, created_by, inliers)
                             values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                          (pid, cid, det_ids[n], before["det"], cmp_["crop_sim"], cmp_["ctx_sim"], cmp_["lamp_before"],
                           cmp_["lamp_now"], cmp_["score"], cmp_["verdict"], cmp_["reasons"], p.id, inl))
                c.execute("update poles set last_checked_at = now(), last_verdict = %s, last_score = %s where id = %s",
                          (cmp_["verdict"], cmp_["score"], pid))
                compared[pid] = cmp_
            if body.not_found:
                before = (prev.get(rc["pole_id"]) or [None])[0]
                c.execute("""insert into pole_comparisons (pole_id, capture_id, detection_id, prev_detection_id, lamp_before, verdict,
                                 reasons, created_by) values (%s, %s, null, %s, %s, 'not_found', %s, %s)""",
                          (rc["pole_id"], cid, before["det"] if before else None, before["lamp"] if before else None,
                           ["pole_not_found_here"], p.id))
                c.execute("update poles set last_checked_at = now(), last_verdict = 'not_found', last_score = null where id = %s",
                          (rc["pole_id"],))
            if matched:                                          # each saved pole's position: all its photos, weighted by 1/u^2
                c.execute("""update poles o set geom = f.g, uncertainty_m = f.u from (
                                 select pole_id,
                                        ST_SetSRID(ST_MakePoint(sum(ST_X(geom) / (u * u)) / sum(1 / (u * u)),
                                                                sum(ST_Y(geom) / (u * u)) / sum(1 / (u * u))), 4326) as g,
                                        greatest(3, 1 / sqrt(sum(1 / (u * u)))) as u
                                 from (select pole_id, geom, greatest(coalesce(uncertainty_m, 30), 1) as u from pole_detections
                                       where pole_id = any(%s) and geom is not null) x group by pole_id) f
                             where o.id = f.pole_id""", (list(matched.values()),))
                c.execute("""update poles o set observations = (select count(*) from pole_detections d where d.pole_id = o.id)
                             where o.id = any(%s)""", (list(matched.values()),))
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
    audit.note(request, object_id=str(cid), new_poles=len(new_ids), matched_poles=len(matched), boxes=len(last["boxes"]),
               **({"recheck": rc["pole_id"]} if rc else {}))
    for n, pid in new_ids.items():
        pos = poles[n]["position"]
        audit.also(request, action="pole.save", object_type="pole", object_id=pid, capture=cid, conf=poles[n]["conf"],
                   distance_m=pos["distance_m"], distance_kind=pos["distance_kind"])
    for n, pid in matched.items():
        cm = compared.get(pid, {})
        audit.also(request, action="pole.match", object_type="pole", object_id=pid, capture=cid,
                   decided_by="qr" if last["decisions"][n]["kind"] == "qr" else None, verdict=cm.get("verdict"), score=cm.get("score"))
    if body.not_found:
        audit.also(request, action="pole.not_found", object_type="pole", object_id=rc["pole_id"], capture=cid)
    with pool.connection() as c:
        return {"offline": False, **_capture(c, cid, p)}


# ------------------------------------------------------------------------------------------------ reading
def _capture(c, cid, p):
    r = c.execute("""select id, corporation_id, user_id, captured_at, saved_at, ST_Y(geom), ST_X(geom), gps_accuracy_m,
                            heading_deg, pitch_deg, orientation, rotation_deg, width, height, hfov_deg, vfov_deg, kind, recheck_pole_id,
                            photo_path
                     from pole_captures where id = %s""", (cid,)).fetchone()
    if not r or r[1] != p.corporation_id:
        raise HTTPException(404, "That pole photo was not found.")
    boxes = c.execute("""select d.cls, d.n, d.conf, d.x1, d.y1, d.x2, d.y2, d.kept, d.pole_id, ST_Y(d.geom), ST_X(d.geom),
                                d.distance_m, d.distance_kind, d.uncertainty_m, d.bearing_deg, d.decision, d.decided_by, d.auto_kind,
                                d.score, d.lamp, o.deleted_at is not null, d.manual
                         from pole_detections d left join poles o on o.id = d.pole_id
                         where d.capture_id = %s order by d.cls desc, d.n""", (cid,)).fetchall()
    cmps = {x[0]: x for x in c.execute("""select pole_id, verdict, score, reasons, crop_sim, ctx_sim, lamp_before, lamp_now
                                         from pole_comparisons where capture_id = %s""", (cid,)).fetchall()}
    cmp_ = lambda pid: ({"verdict": cmps[pid][1], "score": cmps[pid][2], "reasons": cmps[pid][3], "crop_sim": cmps[pid][4],   # noqa: E731
                         "ctx_sim": cmps[pid][5], "lamp_before": cmps[pid][6], "lamp_now": cmps[pid][7]} if pid in cmps else None)
    return {"capture": {"id": r[0], "mine": r[2] == p.id, "captured_at": _iso(r[3]), "saved_at": _iso(r[4]), "lat": r[5], "lon": r[6],
                        "accuracy_m": r[7], "heading_deg": r[8], "pitch_deg": r[9], "orientation": r[10], "rotation_deg": r[11],
                        "width": r[12], "height": r[13], "hfov_deg": r[14], "vfov_deg": r[15], "kind": r[16], "recheck_pole_id": r[17],
                        "photo_v": _v(r[18]),
                        "not_found": cmp_(r[17]) if r[17] and cmps.get(r[17], (None, None))[1] == "not_found" else None},
            "boxes": [{"cls": b[0], "n": b[1], "conf": b[2], "x1": b[3], "y1": b[4], "x2": b[5], "y2": b[6], "kept": b[7],
                       "pole_id": b[8], "lat": b[9], "lon": b[10], "distance_m": b[11], "distance_kind": b[12],
                       "uncertainty_m": b[13], "bearing_deg": b[14], "decision": b[15], "decided_by": b[16], "auto_kind": b[17],
                       "score": b[18], "similarity": match.similarity(b[18]) if b[18] is not None else None, "lamp": b[19],
                       "pole_deleted": b[20], "manual": b[21], "comparison": cmp_(b[8]) if b[8] else None} for b in boxes]}


@router.get("/captures/{capture_id}")
def capture(capture_id: int, request: Request):
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        return {"offline": False, **_capture(c, capture_id, p)}


@router.get("/poles")
def my_poles(request: Request):
    """the poles this officer saved (not deleted), newest first, with the last check"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        rows = c.execute("""select id, created_at, conf, distance_m, distance_kind, uncertainty_m, direction_kind, capture_id,
                                   last_checked_at, last_verdict, last_score, observations, crop_path
                            from poles where created_by = %s and deleted_at is null
                            order by created_at desc, seq desc limit 300""", (p.id,)).fetchall()
    return {"offline": False, "poles": [{"id": r[0], "created_at": _iso(r[1]), "conf": r[2], "distance_m": r[3], "distance_kind": r[4],
                                         "uncertainty_m": r[5], "direction_kind": r[6], "capture_id": r[7], "last_checked_at": _iso(r[8]),
                                         "last_verdict": r[9], "last_score": r[10], "observations": r[11], "crop_v": _v(r[12])} for r in rows]}


@router.get("/poles/{pole_id}")
def pole(pole_id: str, request: Request):
    """one pole: where it is (and how sure), its first photo's boxes, every photo of it (history), the latest comparison
    (old vs new), its last photo (for the re-check overlay), other saved poles nearby"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        r = c.execute("""select id, corporation_id, capture_id, ST_Y(geom), ST_X(geom), uncertainty_m, distance_m, distance_kind,
                                bearing_deg, direction_kind, conf, created_at, created_by, deleted_at, observations, last_checked_at,
                                last_verdict, last_score, manual
                         from poles where id = %s""", (pole_id,)).fetchone()
        if not r or r[1] != p.corporation_id or r[13] is not None:
            raise HTTPException(404, "That pole was not found (or it was deleted).")
        cap = _capture(c, r[2], p)
        hist = c.execute("""select c.id, c.saved_at, c.kind, d.x1, d.y1, d.x2, d.y2, c.width, c.height, k.verdict, k.score, k.reasons,
                                   d.decided_by, d.id, c.photo_path
                            from pole_captures c
                            left join pole_detections d on d.capture_id = c.id and d.pole_id = %s
                            left join pole_comparisons k on k.capture_id = c.id and k.pole_id = %s
                            where d.id is not null or k.id is not null
                            order by c.saved_at desc, c.id desc""", (pole_id, pole_id)).fetchall()
        latest = c.execute("""select k.verdict, k.score, k.reasons, k.crop_sim, k.ctx_sim, k.lamp_before, k.lamp_now, k.created_at,
                                     nd.capture_id, nd.x1, nd.y1, nd.x2, nd.y2, nc.width, nc.height, nc.photo_path,
                                     pd.capture_id, pd.x1, pd.y1, pd.x2, pd.y2, pc.width, pc.height, pc.photo_path, pc.saved_at
                              from pole_comparisons k
                              left join pole_detections nd on nd.id = k.detection_id left join pole_captures nc on nc.id = nd.capture_id
                              left join pole_detections pd on pd.id = k.prev_detection_id left join pole_captures pc on pc.id = pd.capture_id
                              where k.pole_id = %s order by k.created_at desc, k.id desc limit 1""", (pole_id,)).fetchone()
        near = []
        if r[3] is not None:
            near = c.execute("""select id, ST_Y(geom), ST_X(geom), uncertainty_m from poles
                                where corporation_id = %s and id <> %s and geom is not null and deleted_at is null
                                  and ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography, 150)
                                order by geom <-> ST_SetSRID(ST_MakePoint(%s, %s), 4326) limit 30""",
                             (p.corporation_id, pole_id, r[4], r[3], r[4], r[3])).fetchall()
    shot = lambda cid, x1, y1, x2, y2, w, h, path: ({"capture_id": cid, "width": w, "height": h, "photo_v": _v(path),   # noqa: E731
                                              "box": {"x1": x1, "y1": y1, "x2": x2, "y2": y2}} if cid else None)
    last = next((h for h in hist if h[3] is not None), None)
    return {"offline": False,
            "pole": {"id": r[0], "capture_id": r[2], "lat": r[3], "lon": r[4], "uncertainty_m": r[5], "distance_m": r[6],
                     "distance_kind": r[7], "bearing_deg": r[8], "direction_kind": r[9], "conf": r[10], "created_at": _iso(r[11]),
                     "mine": r[12] == p.id, "observations": r[14], "last_checked_at": _iso(r[15]), "last_verdict": r[16], "last_score": r[17], "manual": r[18]},
            **cap,
            "history": [{"capture_id": h[0], "at": _iso(h[1]), "kind": h[2], "found": h[3] is not None,
                         "verdict": h[9], "score": h[10], "reasons": h[11] or [], "decided_by": h[12], "first": h[0] == r[2]} for h in hist],
            "last_photo": shot(last[0], last[3], last[4], last[5], last[6], last[7], last[8], last[14]) if last else None,
            "latest": None if not latest else {
                "verdict": latest[0], "score": latest[1], "reasons": latest[2] or [], "crop_sim": latest[3], "ctx_sim": latest[4],
                "lamp_before": latest[5], "lamp_now": latest[6], "at": _iso(latest[7]),
                "new": shot(*latest[8:16]), "prev": shot(*latest[16:24]), "prev_at": _iso(latest[24])},
            "nearby": [{"id": n[0], "lat": n[1], "lon": n[2], "uncertainty_m": n[3]} for n in near]}


@router.post("/poles/{pole_id}/delete")
def delete_pole(pole_id: str, request: Request):
    """soft delete (the officer who saved the pole): hidden from the lists and from matching, kept in the database"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c, c.transaction():
        r = c.execute("select corporation_id, created_by, deleted_at from poles where id = %s for update", (pole_id,)).fetchone()
        if not r or r[0] != p.corporation_id:
            raise HTTPException(404, "That pole was not found.")
        if r[1] != p.id:
            raise HTTPException(403, "Only the officer who saved this pole can delete it.")
        if r[2] is not None:
            raise HTTPException(409, "This pole is already deleted.")
        c.execute("update poles set deleted_at = now(), deleted_by = %s where id = %s", (p.id, pole_id))
    audit.note(request, label=pole_id)
    return {"offline": False, "id": pole_id, "deleted": True}


# ------------------------------------------------------------------------------------------------ images
def _file(rel, v=None):
    """the stored JPEG; `v` (the file's key, from the app) must be this file's, else 404: an old address never shows
    another image"""
    if v is not None and v != _v(rel):
        raise HTTPException(404, "That photo is no longer here.")
    try:
        f = store.path_of(rel)
    except ValueError:
        raise HTTPException(404, "Not found.") from None
    if not f.is_file():
        raise HTTPException(404, "The photo file is missing.")
    return FileResponse(f, media_type="image/jpeg", headers=NO_CACHE)


@router.get("/photo/{capture_id}")
def photo(capture_id: int, request: Request, v: Optional[str] = None):
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        r = c.execute("select corporation_id, photo_path from pole_captures where id = %s", (capture_id,)).fetchone()
    if not r or r[0] != p.corporation_id:
        raise HTTPException(404, "That pole photo was not found.")
    return _file(r[1], v)


@router.get("/crop/{pole_id}")
def crop(pole_id: str, request: Request, v: Optional[str] = None):
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        r = c.execute("select corporation_id, crop_path from poles where id = %s", (pole_id,)).fetchone()
    if not r or r[0] != p.corporation_id or not r[1]:
        raise HTTPException(404, "That pole was not found.")
    return _file(r[1], v)


@router.get("/qr/{pole_id}")
def qr_png(pole_id: str, request: Request):
    """the pole's QR label (it holds GEO-CASCADIA:<pole id>)"""
    p = auth.need_principal(request)
    with _pool(request).connection() as c:
        r = c.execute("select corporation_id, deleted_at from poles where id = %s", (pole_id,)).fetchone()
    if not r or r[0] != p.corporation_id or r[1] is not None:
        raise HTTPException(404, "That pole was not found.")
    return Response(qr.png(pole_id), media_type="image/png", headers=NO_CACHE)
