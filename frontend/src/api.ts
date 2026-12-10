import type { Session } from './types'

const root = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '') + '/api/v1'

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export async function api<T>(path: string, options: {
  method?: string
  body?: unknown
  token?: string
  version?: number
  key?: string
  signal?: AbortSignal
} = {}): Promise<T> {
  const headers = new Headers()
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  if (options.token) headers.set('Authorization', 'Bearer ' + options.token)
  if (options.version !== undefined) headers.set('If-Match', String(options.version))
  if (options.key) headers.set('Idempotency-Key', options.key)
  const timeout = AbortSignal.timeout(85_000)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
  const response = await fetch(root + path, {
    method: options.method ?? 'GET',
    headers,
    signal,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null)
    throw new ApiError(response.status,
      typeof result?.detail === 'string' ? result.detail : 'השרת אינו זמין כרגע. נסו שוב.')
  }
  return response.status === 204 ? undefined as T : await response.json() as T
}

export function gameSocket(id: string): WebSocket {
  const url = new URL(root + '/games/' + id + '/ws', window.location.origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return new WebSocket(url)
}

export function remember(session: Session, participantCode?: string) {
  localStorage.setItem('session:' + session.game_id, session.token)
  if (participantCode) sessionStorage.setItem('code:' + session.game_id, participantCode)
}

export function message(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'לא ניתן להתחבר לשרת. בדקו את החיבור ונסו שוב.'
}
