"""Each detected pole's own position from one phone photo: the phone's GPS + a direction + a distance.

The photo arrives upright (the phone turns it before sending). A pinhole camera with typical phone fields of view:
  - direction = the compass direction of the back camera + the box centre's angle off the image centre (horizontal FOV);
  - distance  = where the ray through the box's bottom edge (the pole's base) meets the ground, with the camera
                CAMERA_HEIGHT_M above it and tilted by the phone's pitch (vertical FOV from the photo's shape);
  - capped at MAX_DISTANCE_M; base not visible (box touches the bottom edge) or no tilt -> DEFAULT_DISTANCE_M, marked
    "estimated (base not visible)"; no compass -> the pole is placed at the camera, marked "no direction".
Uncertainty (m) = GPS accuracy + the distance and compass errors combined."""
import math

HFOV_UPRIGHT_DEG = 50.0          # typical phone main camera, photo held upright (portrait)
HFOV_SIDEWAYS_DEG = 65.0         # the same camera held sideways (landscape)
CAMERA_HEIGHT_M = 1.4            # the phone in a standing officer's hands
MAX_DISTANCE_M = 30.0
DEFAULT_DISTANCE_M = 8.0         # base not visible / no tilt
DEFAULT_GPS_ACCURACY_M = 10.0    # when the phone gave a position without its accuracy
PITCH_ERROR_DEG = 3.0            # tilt sensor + hand
COMPASS_ERROR_DEG = 10.0         # a phone compass near poles, wires and vehicles
ESTIMATED_DISTANCE_ERROR_M = 6.0
CAPPED_DISTANCE_ERROR_M = 15.0
BOTTOM_MARGIN_PX = 2.0
EARTH_M_PER_DEG = 111_320.0


def fovs(width, height, zoom=1.0):
    """(horizontal, vertical) field of view in degrees for an upright photo of this shape, taken at `zoom` (camera zoom
    or the digital centre crop): the field of view divided by the zoom (exactly: tan(fov / 2) / zoom)"""
    h = HFOV_UPRIGHT_DEG if height >= width else HFOV_SIDEWAYS_DEG
    z = max(1.0, float(zoom or 1.0))
    h = math.degrees(2 * math.atan(math.tan(math.radians(h / 2)) / z))
    v = math.degrees(2 * math.atan(math.tan(math.radians(h / 2)) * height / width))
    return h, v


def _ground(xn, yn, pitch_deg):
    """(forward m, lateral m) where the ray (xn, yn) meets the ground, or None when it points at / above the horizon"""
    p = math.radians(pitch_deg)
    down = yn * math.cos(p) - math.sin(p)
    if down <= 1e-6:
        return None
    t = CAMERA_HEIGHT_M / down
    return t * (math.cos(p) + yn * math.sin(p)), t * xn


def destination(lat, lon, bearing_deg, dist_m):
    b = math.radians(bearing_deg)
    return (lat + dist_m * math.cos(b) / EARTH_M_PER_DEG,
            lon + dist_m * math.sin(b) / (EARTH_M_PER_DEG * math.cos(math.radians(lat))))


def place(box, width, height, meta):
    """one box -> {lat, lon, distance_m, distance_kind, bearing_deg, direction_kind, uncertainty_m, offset_deg}"""
    hf, vf = fovs(width, height, meta.get("zoom"))
    u = (box["x1"] + box["x2"]) / 2
    xn = (u - width / 2) / (width / 2) * math.tan(math.radians(hf / 2))
    yn = (box["y2"] - height / 2) / (height / 2) * math.tan(math.radians(vf / 2))
    pitch = meta.get("pitch_deg")
    offset = math.degrees(math.atan(xn))
    if pitch is None or box["y2"] >= height - BOTTOM_MARGIN_PX:
        dist, kind, d_err = DEFAULT_DISTANCE_M, "estimated_base_not_visible", ESTIMATED_DISTANCE_ERROR_M
    else:
        g = _ground(xn, yn, pitch)
        if g is None or math.hypot(*g) > MAX_DISTANCE_M:
            dist, kind, d_err = MAX_DISTANCE_M, "capped", CAPPED_DISTANCE_ERROR_M
        else:
            dist, kind = math.hypot(*g), "measured"
            offset = math.degrees(math.atan2(g[1], g[0]))
            near = [math.hypot(*x) for x in (_ground(xn, yn, pitch - PITCH_ERROR_DEG), _ground(xn, yn, pitch + PITCH_ERROR_DEG)) if x]
            spread = [min(MAX_DISTANCE_M, d) for d in near] or [MAX_DISTANCE_M]
            d_err = max(abs(d - dist) for d in spread) + 0.1 * dist
    lat, lon, acc = meta.get("lat"), meta.get("lon"), meta.get("accuracy_m")
    gps = acc if acc is not None else DEFAULT_GPS_ACCURACY_M
    heading = meta.get("heading_deg")
    out = {"distance_m": round(dist, 1), "distance_kind": kind, "offset_deg": round(offset, 1)}
    if lat is None or lon is None:
        return {**out, "lat": None, "lon": None, "bearing_deg": None, "uncertainty_m": None,
                "direction_kind": "compass" if heading is not None else "no_direction", "distance_kind": kind}
    if heading is None:
        return {**out, "lat": round(lat, 7), "lon": round(lon, 7), "bearing_deg": None, "direction_kind": "no_direction",
                "uncertainty_m": round(gps + dist, 1)}
    bearing = (heading + offset) % 360
    plat, plon = destination(lat, lon, bearing, dist)
    lateral = dist * math.sin(math.radians(COMPASS_ERROR_DEG))
    return {**out, "lat": round(plat, 7), "lon": round(plon, 7), "bearing_deg": round(bearing, 1), "direction_kind": "compass",
            "uncertainty_m": round(gps + math.hypot(d_err, lateral), 1)}
