import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, gameSocket, message } from './api'
import type { Game } from './types'

export type ReadGame = <T>(path: string, body: unknown, signal?: AbortSignal) => Promise<T>

export type Mutate = (path: string, method: string, version: number, body?: unknown, key?: string) => Promise<Game | undefined>

export function useGame(id: string, token: string, onUnauthorized: () => void) {
  const [game, setGame] = useState<Game>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [connected, setConnected] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const path = '/games/' + id

  const accept = useCallback((snapshot: Game) => {
    setGame(previous => !previous || snapshot.version >= previous.version ? snapshot : previous)
    setError('')
  }, [])

  const reload = useCallback(async (signal?: AbortSignal) => {
    try {
      accept(await api<Game>(path, { token, signal }))
    } catch (cause) {
      if (signal?.aborted) return
      if (cause instanceof ApiError && cause.status === 401) onUnauthorized()
      else if (cause instanceof ApiError && cause.status === 404) setDeleted(true)
      else setError(message(cause))
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [accept, onUnauthorized, path, token])

  useEffect(() => {
    if (deleted) return
    const controller = new AbortController()
    const refresh = () => {
      if (refreshing) {
        refreshAgain = true
        return
      }
      refreshing = true
      void reload(controller.signal).finally(() => {
        refreshing = false
        if (refreshAgain && !controller.signal.aborted) {
          refreshAgain = false
          refresh()
        }
      })
    }
    let refreshing = false
    let refreshAgain = false
    let ready = false
    let attempts = 0
    let socket: WebSocket | undefined
    let retry: number | undefined
    let handshake: number | undefined

    function reconnect() {
      if (controller.signal.aborted) return
      retry = window.setTimeout(connect, Math.min(30_000, 800 * 2 ** attempts++))
    }

    function connect() {
      try {
        socket = gameSocket(id)
      } catch {
        reconnect()
        return
      }
      const current = socket
      handshake = window.setTimeout(() => current.close(), 12_000)
      current.onopen = () => current.send(token)
      current.onmessage = event => {
        if (controller.signal.aborted) return
        const data = JSON.parse(event.data) as { event: string }
        if (data.event === 'ready') {
          window.clearTimeout(handshake)
          attempts = 0
          ready = true
          setConnected(true)
        }
        if (data.event === 'game_deleted') {
          setDeleted(true)
          return
        }
        refresh()
      }
      current.onclose = event => {
        window.clearTimeout(handshake)
        if (controller.signal.aborted) return
        ready = false
        setConnected(false)
        if (event.code === 4401 || event.code === 4404) refresh()
        else reconnect()
      }
      current.onerror = () => current.close()
    }

    refresh()
    connect()
    const poll = window.setInterval(() => {
      if (!ready && document.visibilityState === 'visible') refresh()
    }, 8_000)
    const visible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('online', refresh)

    return () => {
      controller.abort()
      socket?.close()
      window.clearTimeout(retry)
      window.clearTimeout(handshake)
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('online', refresh)
    }
  }, [deleted, id, reload, token])

  const mutate: Mutate = useCallback(async (suffix, method, version, body, key) => {
    try {
      const snapshot = await api<Game | undefined>(path + suffix, { method, token, body, version, key })
      if (snapshot) accept(snapshot)
      else setDeleted(true)
      return snapshot
    } catch (cause) {
      if (cause instanceof ApiError && [401, 403, 404, 409].includes(cause.status)) void reload()
      throw cause
    }
  }, [accept, path, reload, token])

  const read: ReadGame = useCallback(async (suffix, body, signal) => {
    try {
      return await api(path + suffix, { method: 'POST', token, body, signal })
    } catch (cause) {
      if (cause instanceof ApiError && [403, 404, 409].includes(cause.status)) void reload()
      throw cause
    }
  }, [path, reload, token])

  return { game, loading, connected, deleted, error, mutate, reload, read }
}
