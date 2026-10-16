"""D75: the field person's own photo (proof of visit). Not a Street View image: it is the officer's own photo, so it is
stored (Supabase Storage, the private bucket; a 10-minute signed link to signed-in users of the order's corporation /
zone, workorders.wo_photo).

The phone resizes it before sending (web/src/lib/photoResize.ts); the server checks it again and refuses anything else:
a JPEG, its longer side at most PHOTO_MAX_PX, at most PHOTO_MAX_BYTES. The stored file keeps ONE metadata field, the
time the photo was taken: every APPn segment (EXIF with its GPS position and camera serial, XMP, ICC, IPTC…) and every
comment is removed without re-encoding the image, and one small EXIF block with DateTime / DateTimeOriginal is written
in their place.
"""
import io
import struct
from datetime import datetime, timedelta, timezone

PHOTO_MAX_PX = 1280                    # the longer side, in pixels
PHOTO_MAX_BYTES = 400 * 1024           # 400 KB
IST = timezone(timedelta(hours=5, minutes=30))
EXIF_TIME = "%Y:%m:%d %H:%M:%S"


class PhotoProblem(ValueError):
    """a plain sentence for the person (422)"""


def check(content):
    """(width, height) of a JPEG within the limits, else PhotoProblem"""
    if len(content) > PHOTO_MAX_BYTES:
        raise PhotoProblem(f"The photo is too large ({len(content) // 1024} KB; at most {PHOTO_MAX_BYTES // 1024} KB). "
                           "Take it again from the app.")
    from PIL import Image, UnidentifiedImageError
    try:
        im = Image.open(io.BytesIO(content))
        fmt, size = im.format, im.size
        im.verify()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
        raise PhotoProblem("The photo can't be read. Take it again from the app.") from None
    if fmt != "JPEG":
        raise PhotoProblem("The photo must be a JPEG. Take it again from the app.")
    if max(size) > PHOTO_MAX_PX:
        raise PhotoProblem(f"The photo is too big ({size[0]} × {size[1]} pixels; at most {PHOTO_MAX_PX} on the longer "
                           "side). Take it again from the app.")
    return size


def exif_time(content):
    """DateTimeOriginal (else DateTime) of the uploaded JPEG as an IST datetime, or None"""
    from PIL import Image
    try:
        ex = Image.open(io.BytesIO(content)).getexif()
        raw = ex.get_ifd(0x8769).get(0x9003) or ex.get(0x0132)
        return datetime.strptime(str(raw).strip("\x00 "), EXIF_TIME).replace(tzinfo=IST) if raw else None
    except Exception:                                            # noqa: BLE001 - no usable time: none
        return None


def taken_at(content, sent):
    """the time the photo was taken: the photo's own EXIF time, else the phone's (`sent`, ISO 8601), else None. A time
    in the future or more than 30 days old is not believed."""
    t = exif_time(content)
    if t is None and sent:
        try:
            t = datetime.fromisoformat(str(sent).replace("Z", "+00:00"))
            t = t if t.tzinfo else t.replace(tzinfo=IST)
        except ValueError:
            t = None
    now = datetime.now(timezone.utc)
    if t is None or t > now + timedelta(minutes=10) or t < now - timedelta(days=30):
        return None
    return t


def _time_exif(t):
    """an APP1 segment holding only DateTime and DateTimeOriginal (IST)"""
    from PIL import Image
    ex = Image.Exif()
    s = t.astimezone(IST).strftime(EXIF_TIME)
    ex[0x0132] = s                                               # DateTime
    ex.get_ifd(0x8769)[0x9003] = s                               # Exif IFD: DateTimeOriginal
    payload = ex.tobytes()                                       # b"Exif\0\0" + TIFF
    return b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload


def strip(content, t=None):
    """the same JPEG image data without any APPn (except the JFIF APP0) or COM segment, plus one EXIF block with the time
    the photo was taken (when known). Lossless: the image itself is not decoded or re-encoded."""
    if content[:2] != b"\xff\xd8":
        raise PhotoProblem("The photo must be a JPEG. Take it again from the app.")
    out, i, n = [b"\xff\xd8"], 2, len(content)
    inserted = False
    while i < n:
        if content[i] != 0xFF:
            raise PhotoProblem("The photo can't be read. Take it again from the app.")
        marker = content[i + 1]
        if marker == 0xFF:                                       # fill byte
            i += 1
            continue
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:     # no length
            i += 2
            continue
        seglen = struct.unpack(">H", content[i + 2:i + 4])[0]
        seg = content[i:i + 2 + seglen]
        keep = not (0xE1 <= marker <= 0xEF or marker == 0xFE)    # APP1..APP15 and COM go
        if marker != 0xE0 and not inserted:                      # after SOI / JFIF, before anything else
            if t is not None:
                out.append(_time_exif(t))
            inserted = True
        if keep:
            out.append(seg)
        i += 2 + seglen
        if marker == 0xDA:                                       # start of scan: the rest is image data, kept as it is
            out.append(content[i:])
            break
    return b"".join(out)


def prepare(content, sent_time=None):
    """check + strip: (bytes to store, taken_at or None). Raises PhotoProblem with a plain sentence."""
    check(content)
    t = taken_at(content, sent_time)
    return strip(content, t), t
