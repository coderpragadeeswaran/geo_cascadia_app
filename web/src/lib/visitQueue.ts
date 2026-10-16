/** D75: a field answer that could not be sent (no network, or the server not answering) waits ON THE PHONE and is sent
 *  again automatically: when the phone comes back online, every RETRY_MS while the app is open, and when the app opens.
 *  The list shows "Waiting to send (N)". Not a full offline mode: the visits list and photos still need the network.
 *
 *  Each answer carries its own id (clientId): if an earlier try did reach the server and only the reply was lost, the
 *  resend is answered "already recorded" (the server matches the id), never "visited twice". A refusal that a resend
 *  can't fix (the order was re-assigned, a bad photo…) stops the retries and is shown with the server's sentence.
 *
 *  Kept in IndexedDB (the photo is a Blob; localStorage can't hold it), one store per browser, each entry tagged with the
 *  user it belongs to: after a sign-out it waits for that user to sign in again. */
import { ApiError } from '@/api/client'
import type { VisitPayload } from '@/api/workorders'

export const RETRY_MS = 15_000

export interface QueuedVisit {
  key: string                       // = payload.clientId
  woId: number
  userId: number
  street: string | null
  payload: VisitPayload
  queuedAt: number
  tries: number
  state: 'waiting' | 'failed'
  message?: string
}

export interface QueueStore {
  all(): Promise<QueuedVisit[]>
  put(v: QueuedVisit): Promise<void>
  del(key: string): Promise<void>
}

/** a refusal no resend can change (4xx except "too many" / timeout) vs a network drop or a server hiccup */
export function retryable(e: unknown): boolean {
  if (e instanceof ApiError) return e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500
  return true                                                     // TypeError from fetch, aborted, unknown: try again
}

export interface FlushResult { sent: number; waiting: number; failed: number }

/** try every waiting answer of this user once, oldest first */
export async function flushQueue(store: QueueStore, userId: number, send: (v: QueuedVisit) => Promise<unknown>): Promise<FlushResult> {
  const mine = (await store.all()).filter((v) => v.userId === userId).sort((a, b) => a.queuedAt - b.queuedAt)
  let sent = 0
  for (const v of mine) {
    if (v.state !== 'waiting') continue
    try {
      await send(v)
      await store.del(v.key)
      sent++
    } catch (e) {
      if (retryable(e)) await store.put({ ...v, tries: v.tries + 1 })
      else await store.put({ ...v, tries: v.tries + 1, state: 'failed', message: e instanceof Error ? e.message : 'It couldn’t be sent.' })
      if (retryable(e) && e instanceof ApiError && e.status === 0) break   // still offline: don't try the rest now
    }
  }
  const after = (await store.all()).filter((v) => v.userId === userId)
  return { sent, waiting: after.filter((v) => v.state === 'waiting').length, failed: after.filter((v) => v.state === 'failed').length }
}

/** send now; on a network drop keep it on the phone. 'sent' | 'queued'; a refusal throws (shown at once) */
export async function sendOrQueue(store: QueueStore, v: Omit<QueuedVisit, 'queuedAt' | 'tries' | 'state'>,
  send: (v: QueuedVisit) => Promise<unknown>): Promise<'sent' | 'queued'> {
  const item: QueuedVisit = { ...v, queuedAt: Date.now(), tries: 0, state: 'waiting' }
  try {
    await send(item)
    return 'sent'
  } catch (e) {
    if (!retryable(e)) throw e
    await store.put({ ...item, tries: 1 })
    return 'queued'
  }
}

export function memoryStore(): QueueStore {
  const m = new Map<string, QueuedVisit>()
  return {
    all: async () => [...m.values()],
    put: async (v) => { m.set(v.key, v) },
    del: async (k) => { m.delete(k) },
  }
}

const DB = 'gc-field', STORE = 'visits'
function open(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'key' }) }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => fail(r.error)
  })
}
function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((ok, fail) => {
    const t = db.transaction(STORE, mode)
    const req = fn(t.objectStore(STORE))
    t.oncomplete = () => { db.close(); ok(req.result) }
    t.onerror = () => { db.close(); fail(t.error) }
  }))
}
/** the phone's own store (IndexedDB); a browser without it (private mode on some phones) keeps the queue in memory */
export function phoneStore(): QueueStore {
  if (typeof indexedDB === 'undefined') return memoryStore()
  const mem = memoryStore()
  let broken = false
  const guard = <T,>(f: () => Promise<T>, g: () => Promise<T>) => (broken ? g() : f().catch(() => { broken = true; return g() }))
  return {
    all: () => guard(() => tx<QueuedVisit[]>('readonly', (s) => s.getAll() as IDBRequest<QueuedVisit[]>), mem.all),
    put: (v) => guard(() => tx('readwrite', (s) => s.put(v)).then(() => undefined), () => mem.put(v)),
    del: (k) => guard(() => tx('readwrite', (s) => s.delete(k)).then(() => undefined), () => mem.del(k)),
  }
}

/** a fresh id for one answer */
export const newClientId = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
