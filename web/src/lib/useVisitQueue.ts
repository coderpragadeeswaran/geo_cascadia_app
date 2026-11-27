/** D75: the phone's send queue in React: how many answers wait, and the automatic resend (when the phone comes back
 *  online, every RETRY_MS while something waits, when the app opens). One queue per browser (lib/visitQueue.ts). */
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { refreshWo, visitWo } from '@/api/workorders'
import { flushQueue, phoneStore, RETRY_MS, sendOrQueue, type QueuedVisit } from './visitQueue'

export const queueStore = phoneStore()
const CHANGED = 'gc:visit-queue'
const changed = () => window.dispatchEvent(new Event(CHANGED))

/** send one answer now, or keep it on the phone when the network is down: 'sent' (with the server's answer) | 'queued' */
export async function submitVisit(v: Omit<QueuedVisit, 'queuedAt' | 'tries' | 'state'>) {
  let res: Awaited<ReturnType<typeof visitWo>> | null = null
  const state = await sendOrQueue(queueStore, v, async (x) => { res = await visitWo(x.woId, x.payload) })
  changed()
  return { state, res: res as Awaited<ReturnType<typeof visitWo>> | null }
}

/** D85 (Fix 2): Send is instant — the answer goes into the phone's queue at once and the queue sends it straight away
 *  (the hook below sees it waiting and flushes now, then every RETRY_MS). The same client_id makes any second try
 *  "already recorded", never a second visit; a refusal shows on My jobs with the server's sentence. */
export async function queueVisit(v: Omit<QueuedVisit, 'queuedAt' | 'tries' | 'state'>) {
  await queueStore.put({ ...v, queuedAt: Date.now(), tries: 0, state: 'waiting' })
  changed()
}

/** this answer's place in the queue: 'waiting' (not yet sent) | 'failed' (+ the server's sentence) | 'gone' (sent) */
export function useQueuedState(key: string | null) {
  const [st, setSt] = useState<{ state: 'waiting' | 'failed' | 'gone'; tries: number; message?: string }>({ state: 'waiting', tries: 0 })
  useEffect(() => {
    if (!key) return
    let live = true
    const read = async () => {
      const v = (await queueStore.all()).find((x) => x.key === key)
      if (live) setSt(v ? { state: v.state, tries: v.tries, message: v.message } : { state: 'gone', tries: 0 })
    }
    read()
    window.addEventListener(CHANGED, read)
    const t = setInterval(read, 700)
    return () => { live = false; window.removeEventListener(CHANGED, read); clearInterval(t) }
  }, [key])
  return st
}

export function useVisitQueue(userId: number | null | undefined) {
  const qc = useQueryClient()
  const [items, setItems] = useState<QueuedVisit[]>([])
  const reload = useCallback(async () => {
    if (userId == null) return setItems([])
    setItems((await queueStore.all()).filter((v) => v.userId === userId).sort((a, b) => a.queuedAt - b.queuedAt))
  }, [userId])
  const flush = useCallback(async () => {
    if (userId == null) return
    const r = await flushQueue(queueStore, userId, (x) => visitWo(x.woId, x.payload))
    if (r.sent) await refreshWo(qc)
    await reload()
  }, [userId, qc, reload])
  const drop = useCallback(async (key: string) => { await queueStore.del(key); await reload() }, [reload])
  useEffect(() => {
    reload()
    const on = () => { reload() }
    window.addEventListener(CHANGED, on)
    window.addEventListener('online', flush)
    return () => { window.removeEventListener(CHANGED, on); window.removeEventListener('online', flush) }
  }, [reload, flush])
  const waiting = items.filter((v) => v.state === 'waiting').length
  useEffect(() => {                                   // retry while something waits (and once when the app opens)
    if (!waiting) return
    flush()
    const t = setInterval(flush, RETRY_MS)
    return () => clearInterval(t)
  }, [waiting, flush])
  return { items, waiting, failed: items.filter((v) => v.state === 'failed'), flush, drop }
}
