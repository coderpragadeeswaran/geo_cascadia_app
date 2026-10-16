/** D75: the field person's own photo, made small on the phone before it is sent: the longer side at most PHOTO_MAX_PX and
 *  the file at most PHOTO_MAX_BYTES (the server checks both again: backend/app/fieldphoto.py). Drawing it on a canvas and
 *  saving a new JPEG drops every metadata field of the original (GPS position, camera serial…); the one field kept, the
 *  time it was taken, is read first and sent alongside (the server writes it back as the photo's only EXIF field). */
export const PHOTO_MAX_PX = 1280
export const PHOTO_MAX_BYTES = 400 * 1024
const QUALITIES = [0.85, 0.76, 0.68, 0.6, 0.52, 0.45]

/** the size to draw at: the longer side ≤ max, never enlarged */
export function fitSize(w: number, h: number, max = PHOTO_MAX_PX): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

/** DateTimeOriginal (else DateTime) of a JPEG's EXIF, as "YYYY-MM-DDTHH:MM:SS" (the phone's local time), or null */
export function exifDateTime(buf: ArrayBuffer): string | null {
  const d = new DataView(buf)
  if (d.byteLength < 4 || d.getUint16(0) !== 0xffd8) return null
  let i = 2
  while (i + 4 <= d.byteLength) {
    if (d.getUint8(i) !== 0xff) return null
    const marker = d.getUint8(i + 1)
    const len = d.getUint16(i + 2)
    if (marker === 0xda) return null                                   // image data: no EXIF before it
    if (marker === 0xe1 && i + 10 <= d.byteLength && d.getUint32(i + 4) === 0x45786966) return tiffTime(d, i + 10)   // "Exif"
    i += 2 + len
  }
  return null
}

function tiffTime(d: DataView, t: number): string | null {
  if (t + 8 > d.byteLength) return null
  const le = d.getUint16(t) === 0x4949
  const u16 = (o: number) => d.getUint16(t + o, le)
  const u32 = (o: number) => d.getUint32(t + o, le)
  const ascii = (o: number, n: number) => { let s = ''; for (let k = 0; k < n && t + o + k < d.byteLength; k++) { const c = d.getUint8(t + o + k); if (!c) break; s += String.fromCharCode(c) } return s }
  const entries = (ifd: number) => {
    const out = new Map<number, number>()                             // tag -> value offset (or value)
    if (t + ifd + 2 > d.byteLength) return out
    const n = u16(ifd)
    for (let k = 0; k < n; k++) {
      const e = ifd + 2 + k * 12
      if (t + e + 12 > d.byteLength) break
      out.set(u16(e), e)
    }
    return out
  }
  const str = (e: number | undefined) => {                            // an ASCII entry: inline when ≤ 4 bytes, else at its offset
    if (e == null) return null
    const n = u32(e + 4)
    return ascii(n <= 4 ? e + 8 : u32(e + 8), n)
  }
  const ifd0 = entries(u32(4))
  const exifPtr = ifd0.get(0x8769)
  const sub = exifPtr != null ? entries(u32(exifPtr + 8)) : new Map<number, number>()
  const raw = str(sub.get(0x9003)) || str(ifd0.get(0x0132))
  const m = raw && /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(raw)
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : null
}

export interface ResizedPhoto { blob: Blob; width: number; height: number; takenAt: string | null }

/** the photo as it is sent: a JPEG within both limits (browser only) */
export async function resizePhoto(file: File): Promise<ResizedPhoto> {
  const head = await file.slice(0, 256 * 1024).arrayBuffer()
  const exifTime = exifDateTime(head)
  // the phone's own clock when the photo carries no time (a camera photo taken just now)
  const takenAt = exifTime ?? (file.lastModified ? localIso(new Date(file.lastModified)) : null)
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  let { w, h } = fitSize(bmp.width, bmp.height)
  for (let shrink = 0; shrink < 4; shrink++) {
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
    for (const q of QUALITIES) {
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', q))
      if (blob && blob.size <= PHOTO_MAX_BYTES) { bmp.close?.(); return { blob, width: w, height: h, takenAt } }
    }
    w = Math.round(w * 0.8); h = Math.round(h * 0.8)                   // still too large at the lowest quality: smaller
  }
  bmp.close?.()
  throw new Error('The photo is too large. Take it again.')
}

/** "2026-10-16T09:41:05+05:30" in the phone's own time zone */
export function localIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` +
    `${sign}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`
}
