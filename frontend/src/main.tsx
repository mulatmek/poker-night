import { useCallback, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ShieldCheck, WifiOff } from 'lucide-react'
import { Dashboard } from './dashboard'
import { Home, Join } from './entry'
import { Settlement } from './settlement'
import { Brand, Busy, ErrorMessage } from './ui'
import { useGame } from './useGame'
import './styles.css'

function GameView({ id, token, settlement, expired, promote }: {
  id: string; token: string; settlement: boolean; expired: () => void; promote: () => void
}) {
  const { game, loading, error, deleted, connected, reload, mutate } = useGame(id, token, expired)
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
        {settlement ? <Settlement game={game} mutate={mutate} /> : <Dashboard game={game} mutate={mutate} />}
      </>}
  </>
}

function GameRoute({ id, settlement }: { id: string; settlement: boolean }) {
  const [token, setToken] = useState(() => localStorage.getItem('session:' + id) ?? '')
  const [login, setLogin] = useState(false)
  const expired = useCallback(() => {
    localStorage.removeItem('session:' + id)
    setToken('')
  }, [id])

  if (!token || login) return <>
    <header className="topbar"><div className="shell topbar-inner"><Brand /></div></header>
    <main>
      <Join gameId={id} initialRole={login ? 'admin' : 'viewer'} onBack={token ? () => setLogin(false) : undefined}
        joined={session => { setToken(session.token); setLogin(false) }} />
    </main>
  </>
  return <GameView key={token} id={id} token={token} settlement={settlement} expired={expired} promote={() => setLogin(true)} />
}

const path = window.location.pathname
const match = /^\/game\/([A-Za-z0-9_-]{24})(\/settlement)?\/?$/.exec(path)
const app = match ? <GameRoute id={match[1]} settlement={Boolean(match[2])} /> : path === '/' ? <Home />
  : <main className="shell narrow state-panel panel"><h1>העמוד אינו זמין</h1><a className="button primary" href="/">חזרה לעמוד הבית</a></main>
createRoot(document.getElementById('root')!).render(app)
