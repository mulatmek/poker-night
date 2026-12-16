import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ShieldCheck, WifiOff } from 'lucide-react'
import { Dashboard } from './dashboard'
import { Home, Join } from './entry'
import { OwnerDashboard } from './owner'
import { Settlement } from './settlement'
import { Brand, Busy, ErrorMessage } from './ui'
import { useGame } from './useGame'
import { forgetViewerCode, removeLegacyStoredCodes } from './viewerCode'
import './styles.css'

function GameView({ id, token, settlement, expired, promote }: {
  id: string; token: string; settlement: boolean; expired: () => void; promote: () => void
}) {
  const { game, loading, error, deleted, connected, reload, mutate, read } = useGame(id, token, expired)
  useEffect(() => {
    if (deleted || game?.role === 'viewer') forgetViewerCode(id)
  }, [deleted, game?.role, id])
  return <>
    <header className="topbar"><div className="shell topbar-inner">
      <Brand />
      <div className="topbar-actions">
        {game && !deleted && !connected && <span className="connection" role="status"><WifiOff size={16} /> חיבור בזמן אמת נותק</span>}
        {game?.role === 'admin' && !deleted && <span className="header-note"><ShieldCheck size={17} /> מצב מנהל</span>}
        {game?.role === 'viewer' && !deleted && <button className="button quiet" type="button" onClick={promote}><ShieldCheck size={17} /> התחבר כמנהל</button>}
      </div>
    </div></header>
    {deleted ? <main className="shell narrow state-panel panel"><h1>המשחק אינו זמין</h1><a className="button primary" href="/">חזרה לעמוד הבית</a></main>
      : !game ? <main className="shell narrow state-panel panel">
        {loading ? <Busy>טוענים את המשחק, ייתכן שהשרת מתעורר…</Busy> : <>
          <ErrorMessage error={error} /><button className="button secondary" type="button" onClick={() => void reload()}>נסה שוב</button>
        </>}
      </main> : <>
        {error && <div className="shell"><ErrorMessage error={error} /></div>}
        {settlement ? <Settlement game={game} mutate={mutate} read={read} /> : <Dashboard game={game} mutate={mutate} read={read} />}
      </>}
  </>
}

function GameRoute({ id, settlement, handoffCode, clearHandoff }: {
  id: string; settlement: boolean; handoffCode?: string; clearHandoff: () => void
}) {
  const [token, setToken] = useState(() => localStorage.getItem('session:' + id) ?? '')
  const [login, setLogin] = useState(false)
  const expired = useCallback(() => {
    localStorage.removeItem('session:' + id)
    forgetViewerCode(id)
    setToken('')
  }, [id])

  if (!token || login || handoffCode) return <>
    <header className="topbar"><div className="shell topbar-inner"><Brand /></div></header>
    <main>
      <Join key={handoffCode ? 'handoff-link' : 'sign-in'} gameId={id} initialRole={login ? 'admin' : 'viewer'} handoffCode={handoffCode}
        onBack={token || handoffCode ? () => { setLogin(false); clearHandoff() } : undefined}
        joined={session => { setToken(session.token); setLogin(false); clearHandoff() }} />
    </main>
  </>
  return <GameView key={token} id={id} token={token} settlement={settlement} expired={expired} promote={() => setLogin(true)} />
}

const gamePath = /^\/game\/([A-Za-z0-9_-]{24})(\/settlement)?\/?$/

function readRoute() {
  const { pathname: path, search, hash } = window.location
  const match = gamePath.exec(path)
  if (!match || match[2] || !hash.startsWith('#handoff=')) return { path }
  const code = /^#handoff=([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.exec(hash)?.[1]
  window.history.replaceState(window.history.state, '', path + search)
  return { path, handoffCode: code }
}

function App({ initialRoute }: { initialRoute: ReturnType<typeof readRoute> }) {
  const [{ path, handoffCode }, setRoute] = useState(initialRoute)
  useEffect(() => {
    const changed = () => {
      const next = readRoute()
      // Fragment navigation can emit both events. The first one already removed the secret.
      setRoute(previous => next.path === previous.path && !next.handoffCode ? previous : next)
    }
    window.addEventListener('popstate', changed)
    window.addEventListener('hashchange', changed)
    return () => {
      window.removeEventListener('popstate', changed)
      window.removeEventListener('hashchange', changed)
    }
  }, [])
  const match = gamePath.exec(path)
  if (match) return <GameRoute key={match[1]} id={match[1]} settlement={Boolean(match[2])}
    handoffCode={handoffCode} clearHandoff={() => setRoute({ path })} />
  if (path === '/owner' || path === '/owner/') return <OwnerDashboard />
  if (path === '/') return <Home navigate={destination => {
    window.history.pushState(null, '', destination)
    setRoute({ path: destination })
  }} />
  return <main className="shell narrow state-panel panel"><h1>העמוד אינו זמין</h1><a className="button primary" href="/">חזרה לעמוד הבית</a></main>
}

removeLegacyStoredCodes(sessionStorage)
removeLegacyStoredCodes(localStorage)
const initialRoute = readRoute()
createRoot(document.getElementById('root')!).render(<App initialRoute={initialRoute} />)
