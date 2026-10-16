import { useUi } from '@/store/ui'

export const API_URL = (import.meta.env?.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || 'http://localhost:8000'

export class ApiError extends Error {
  constructor(message: string, public status: number, public offline?: boolean) {
    super(message)
  }
}

/** fetch JSON from the backend; mirrors the `offline` flag of every response into the UI store (D4). */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    // D69: the session is an httpOnly cookie, sent with every call (the API is on another port, same site)
    res = await fetch(`${API_URL}${path}`, { credentials: 'include', ...init })
  } catch (e) {
    if (init?.signal?.aborted) throw e                 // cancelled by the caller: not an outage
    useUi.getState().setApiReachable(false)
    throw new ApiError('The server isn’t answering. Try again in a moment.', 0)
  }
  useUi.getState().setApiReachable(true)
  const body = await res.json().catch(() => ({}))
  if (typeof body?.offline === 'boolean') useUi.getState().setOffline(body.offline)
  // D69: the session ended (expired, or signed out elsewhere): the app goes back to the sign-in page
  if (res.status === 401 && path !== '/auth/login' && typeof window !== 'undefined') window.dispatchEvent(new Event('gc:signed-out'))
  if (!res.ok) throw new ApiError(plainError(body?.detail, res.status), res.status, body?.offline)
  return body as T
}

/** D72: what a refusal or failure says on screen: the server's own plain sentence, never a status code or a raw list */
export function plainError(detail: unknown, status: number): string {
  // D74: the server's own sentence, without its "Not allowed:" prefix (a refusal reads as one plain sentence)
  if (typeof detail === 'string' && detail) return detail.replace(/^Not allowed:\s*/, '').replace(/^./, (c) => c.toUpperCase())
  if (Array.isArray(detail)) return 'Some of the entries aren’t valid. Check them and try again.'
  if (status === 401) return 'Sign in to use the app.'
  if (status === 403) return 'Your role can’t do this.'
  if (status === 404) return 'This was not found. It may have been removed.'
  return status >= 500 ? 'Something went wrong on the server. Try again in a moment.' : 'That didn’t work. Try again.'
}
