import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, api, message } from './api'
import { jerusalem } from './format'
import { Brand, Busy, ErrorMessage, formData } from './ui'

const labels = { ACTIVE: 'פעילים', EXPIRED: 'פג תוקפם', COMPLETED: 'הושלמו' }
const statuses = { ACTIVE: 'פעיל', EXPIRED: 'פג תוקף', COMPLETED: 'הושלם' }
type Status = keyof typeof labels
type GameSummary = {
  id: string
  name: string
  status: Status
  created_at: string
  expires_at: string
  completed_at: string | null
}

export function OwnerDashboard() {
  const [games, setGames] = useState<GameSummary[] | null>(null)
  const [filters, setFilters] = useState<Status[]>(['ACTIVE'])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const request = new AbortController()
    void api<GameSummary[]>('/owner/games', { signal: request.signal })
      .then(setGames)
      .catch(cause => {
        if (!request.signal.aborted && !(cause instanceof ApiError && cause.status === 401)) {
          setError(message(cause))
        }
      })
      .finally(() => { if (!request.signal.aborted) setBusy(false) })
    return () => request.abort()
  }, [])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setGames(null)
      setError(message(cause))
    } finally {
      setBusy(false)
    }
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    const data = formData(event)
    await run(async () => {
      await api('/owner/session', {
        method: 'POST',
        body: { username: data.get('username'), password: data.get('password') },
      })
      setGames(await api<GameSummary[]>('/owner/games'))
    })
  }

  const visible = games?.filter(game => filters.includes(game.status))
  return <>
    <header className="topbar"><div className="shell topbar-inner"><Brand /></div></header>
    <main className="shell owner-wrap">
      <section className="panel entry-panel">
        <h1>ניהול כללי</h1>
        {games ? <>
          <div className="owner-actions">
            <button type="button" className="button secondary" disabled={busy}
              onClick={() => void run(async () => setGames(await api<GameSummary[]>('/owner/games')))}>רענן משחקים</button>
            <button type="button" className="button quiet" disabled={busy}
              onClick={() => void run(async () => {
                await api('/owner/session', { method: 'DELETE' })
                setGames(null)
                setFilters(['ACTIVE'])
              })}>התנתק</button>
          </div>
          <fieldset className="owner-filters">
            <legend>סינון לפי מצב</legend>
            {(Object.keys(labels) as Status[]).map(status => <label key={status} className="participation-toggle">
              <input type="checkbox" checked={filters.includes(status)} onChange={event => {
                const checked = event.target.checked
                setFilters(current => checked ? [...current, status] : current.filter(value => value !== status))
              }} /> {labels[status]}
            </label>)}
          </fieldset>
          {visible?.length ? <ul className="owner-games">{visible.map(game => <li key={game.id}>
            <div><strong>{game.name}</strong><span>{statuses[game.status]}</span></div>
            <div className="muted small">
              <span>נפתח <bdi>{jerusalem(game.created_at)}</bdi></span>
              <span>{game.completed_at ? 'הושלם' : 'תוקף עד'} <bdi>{jerusalem(game.completed_at ?? game.expires_at)}</bdi></span>
            </div>
          </li>)}</ul> : <p className="muted">אין משחקים במצבים שסומנו.</p>}
        </> : <form onSubmit={signIn}>
          <fieldset disabled={busy}>
            <label>שם משתמש<input name="username" autoComplete="username" dir="ltr" maxLength={128} required /></label>
            <label>סיסמת ניהול כללית<input name="password" type="password" autoComplete="current-password" dir="ltr" maxLength={128} required /></label>
            <label className="participation-toggle"><input type="checkbox" required /> התחברות כמנהל כללי</label>
          </fieldset>
          <button className="button primary wide" disabled={busy}>התחבר</button>
        </form>}
        {busy && <Busy>מתחברים לשרת…</Busy>}
        <ErrorMessage error={error} />
      </section>
    </main>
  </>
}
