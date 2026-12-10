import { useEffect, useState, type ReactNode } from 'react'
import {
  Banknote, Check, ChevronDown, Clock3, Coins, CreditCard, Ellipsis, Flag, LogOut, Plus,
  Share2, Spade, Timer, Trash2, UserPlus, UsersRound, Wallet,
} from 'lucide-react'
import { ActionDialog, type Action } from './actions'
import { jerusalem } from './format'
import { HandoffDialog } from './handoff'
import { Invite } from './sharing'
import type { Game, Player, Status } from './types'
import { Amount } from './ui'
import type { Mutate } from './useGame'

export const statuses = { ACTIVE: 'משחק פעיל', EXPIRED: 'פג תוקף המשחק', COMPLETED: 'משחק הושלם' }

export function useClock() {
  const [time, setTime] = useState(Date.now())
  useEffect(() => {
    const clock = window.setInterval(() => setTime(Date.now()), 1000)
    return () => window.clearInterval(clock)
  }, [])
  return time
}

function remaining(expiresAt: string, time: number) {
  const minutes = Math.max(0, Math.ceil((Date.parse(expiresAt) - time) / 60_000))
  if (minutes < 60) return minutes + ' דקות נותרו'
  return Math.floor(minutes / 60) + ' שעות ו־' + minutes % 60 + ' דקות נותרו'
}

function Metric({ label, value, icon, tone }: { label: string; value: ReactNode; icon: ReactNode; tone?: string }) {
  return <div className="metric panel">
    <span className={'metric-icon ' + (tone ?? '')}>{icon}</span>
    <div><span className="metric-label">{label}</span><strong>{value}</strong></div>
  </div>
}

export function StatusPill({ status }: { status: Status }) {
  return <span className={'status-pill ' + status.toLowerCase()}>
    {status === 'COMPLETED' ? <Check size={15} /> : <span className="status-dot" />} {statuses[status]}
  </span>
}

function PlayerCard({ player, buyIn, admin, managesGame = false, handingOff = false, open }: {
  player: Player; buyIn: number; admin: boolean; managesGame?: boolean; handingOff?: boolean; open: (action: Action) => void
}) {
  const exited = player.status === 'EXITED'
  return <article className="panel player-card" aria-label={player.display_name}>
    <div className="player-heading">
      <span className={'avatar ' + (exited ? 'inactive' : '')}>{Array.from(player.name)[0]}</span>
      <div className="player-identity"><h3>{player.display_name}</h3>
        {managesGame && <p className="manager-tag">מנהל המשחק</p>}
        <p className="muted">{exited && player.exited_at ? 'יצא ' + jerusalem(player.exited_at) : player.buy_ins + ' ' + (player.buy_ins === 1 ? 'כניסה' : 'כניסות')}</p>
      </div>
      {admin && <details className="action-menu">
        <summary className="icon-button" aria-label={'פעולות עבור ' + player.display_name}><Ellipsis size={21} /></summary>
        <div className="menu-content">
          <button type="button" onClick={event => {
            event.currentTarget.closest('details')?.removeAttribute('open')
            open({ type: 'rename', player })
          }}>ערוך שם</button>
          {exited && <>
            <button type="button" onClick={event => {
              event.currentTarget.closest('details')?.removeAttribute('open')
              open({ type: 'correct-exit', player })
            }}>תיקון שווי צ׳יפים</button>
            <button type="button" onClick={event => {
              event.currentTarget.closest('details')?.removeAttribute('open')
              open({ type: 'undo-exit', player })
            }}>בטל יציאה</button>
          </>}
          {!managesGame && <button className="danger-text" type="button" onClick={event => {
            event.currentTarget.closest('details')?.removeAttribute('open')
            open({ type: 'remove-player', player })
          }}>מחק שחקן</button>}
        </div>
      </details>}
    </div>
    <div className="player-finance">
      <div><span>סך הרכישות</span><strong><Amount value={player.purchased} /></strong></div>
      <div><span>שולם במזומן</span><strong><Amount value={player.cash} /></strong></div>
      <div><span>לתשלום בסיום</span><strong><Amount value={player.deferred} /></strong></div>
    </div>
    {exited && <dl className="exit-values">
      <div><dt>שווי צ׳יפים</dt><dd><Amount value={player.final ?? 0} /></dd></div>
      <div><dt>רווח והפסד</dt><dd className={(player.profit ?? 0) < 0 ? 'danger-text' : 'accent'}><Amount value={player.profit ?? 0} signed /></dd></div>
      <div><dt>יתרה להתחשבנות</dt><dd><Amount value={player.balance ?? 0} signed /></dd></div>
    </dl>}
    <details className="purchase-log">
      <summary><span>פירוט רכישות <span className="count">{player.purchases.length}</span></span><ChevronDown size={17} /></summary>
      {player.purchases.length ? <ul>
        {player.purchases.map(purchase => <li key={purchase.id}>
          <div><strong><Amount value={purchase.amount} /></strong><span>{purchase.method === 'CASH' ? 'מזומן' : 'לתשלום בסיום'} · {jerusalem(purchase.created_at)}</span></div>
          {admin && <div className="log-actions">
            <button type="button" className="button quiet" onClick={() => open({ type: 'edit-purchase', purchase })}>תיקון</button>
            <button type="button" className="icon-button danger-text" aria-label="מחק רכישה" onClick={() => open({ type: 'remove-purchase', purchase })}><Trash2 size={16} /></button>
          </div>}
        </li>)}
      </ul> : <p className="muted">אין רכישות רשומות.</p>}
    </details>
    {admin && !exited && <div className="player-buttons">
      <button type="button" className="button add-buy" aria-label={'רכישה נוספת עבור ' + player.display_name} disabled={handingOff} onClick={() => open({ type: 'add-purchase', player })}><Plus size={17} /><Amount value={buyIn} /></button>
      <button type="button" className="button secondary" onClick={() => open({ type: 'exit', player })}><LogOut size={16} /> יציאה</button>
    </div>}
  </article>
}

export function Dashboard({ game, mutate }: { game: Game; mutate: Mutate }) {
  const [dialog, setDialog] = useState<{ action: Action; snapshot: Game }>()
  const [invite, setInvite] = useState(false)
  const [handoffOpen, setHandoffOpen] = useState(false)
  const time = useClock()
  const status = game.status === 'ACTIVE' && Date.parse(game.expires_at) <= time ? 'EXPIRED' : game.status
  const admin = game.role === 'admin'
  const editable = admin && status === 'ACTIVE'
  const active = game.players.filter(player => player.status === 'ACTIVE')
  const exited = game.players.filter(player => player.status === 'EXITED')
  const handoff = game.admin_handoff && Date.parse(game.admin_handoff.expires_at) > time ? game.admin_handoff : null
  const open = (action: Action) => {
    if (action.type === 'exit' && action.player.id === game.admin_player_id) setHandoffOpen(true)
    else setDialog({ action, snapshot: game })
  }
  return <main className="shell dashboard">
    <section className="game-heading">
      <div>
        <div className="heading-meta"><StatusPill status={status} />{status === 'ACTIVE' && <span className="muted"><Clock3 size={16} /> {remaining(game.expires_at, time)}</span>}</div>
        <h1>{game.name}</h1>
        <p className="game-buy"><Coins size={18} /> מחיר כניסה <Amount value={game.buy_in} /></p>
      </div>
      <div className="game-actions">
        <button className="button secondary" type="button" onClick={() => setInvite(true)}><Share2 size={18} /> שתף משחק</button>
        {(admin || status === 'COMPLETED') && <a className="button primary" href={'/game/' + game.id + '/settlement'}><Flag size={18} /> {status === 'COMPLETED' ? 'סיכום משחק' : 'סיים משחק'}</a>}
      </div>
    </section>

    <div className="metrics" aria-label="סיכום כספי">
      <Metric label="סך הרכישות" value={<Amount value={game.totals.purchased} />} icon={<Wallet size={21} />} />
      <Metric label="מזומן בקופה" value={<Amount value={game.totals.cash} />} icon={<Banknote size={21} />} tone="emerald" />
      <Metric label="לתשלום בסיום" value={<Amount value={game.totals.deferred} />} icon={<CreditCard size={21} />} tone="gold" />
      <Metric label="שחקנים פעילים" value={active.length} icon={<UsersRound size={21} />} />
    </div>

    {status === 'EXPIRED' && <p className="notice">המשחק פג. אפשר לצפות ברשומות ולסיים את ההתחשבנות.</p>}
    {editable && handoff && <div className="notice">
      העברת הניהול ממתינה לאישור של {active.find(player => player.id === handoff.recipient_id)?.display_name}.
      <button type="button" className="button secondary" onClick={() => setHandoffOpen(true)}>ניהול ההעברה</button>
    </div>}
    <section className="roster" aria-labelledby="active-title">
      <div className="section-heading"><h2 id="active-title">שחקנים פעילים <span className="count">{active.length}</span></h2>
        {editable && <button type="button" className="button primary" onClick={() => open({ type: 'add-player' })}><UserPlus size={18} /> הוסף שחקן</button>}
      </div>
      {active.length ? <div className="player-grid">{active.map(player => <PlayerCard key={player.id} player={player} buyIn={game.buy_in} admin={editable}
        managesGame={player.id === game.admin_player_id} handingOff={Boolean(handoff) && player.id === game.admin_player_id} open={open} />)}</div>
        : <div className="empty panel"><span className="section-icon"><Spade size={23} /></span><h3>אין שחקנים פעילים</h3>{editable && <p>הוסיפו שחקן כדי לרשום את הרכישה הראשונה.</p>}</div>}
    </section>

    <section className="roster" aria-labelledby="exited-title">
      <div className="section-heading"><h2 id="exited-title">שחקנים שיצאו <span className="count">{exited.length}</span></h2></div>
      {exited.length ? <div className="player-grid">{exited.map(player => <PlayerCard key={player.id} player={player} buyIn={game.buy_in} admin={editable} open={open} />)}</div>
        : <p className="empty-line">אף שחקן עדיין לא יצא.</p>}
    </section>

    {admin && <div className="management" aria-label="ניהול משחק">
      {status !== 'COMPLETED' && <button className="button secondary" type="button" onClick={() => open({ type: 'extend' })}><Timer size={17} /> הארך משחק</button>}
      <button className="button quiet danger-text" type="button" onClick={() => open({ type: 'delete-game' })}><Trash2 size={17} /> מחק משחק</button>
    </div>}
    {admin && dialog && <ActionDialog action={dialog.action} game={dialog.snapshot} mutate={mutate} close={() => setDialog(undefined)} />}
    {editable && handoffOpen && <HandoffDialog game={{ ...game, admin_handoff: handoff }} mutate={mutate} close={() => setHandoffOpen(false)} />}
    {invite && <Invite game={game} close={() => setInvite(false)} />}
  </main>
}
