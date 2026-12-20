import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Banknote, Check, ChevronDown, Clock3, Coins, CreditCard, Ellipsis, FileText, Flag, LogOut, Plus,
  MessageCircle, Share2, Spade, Timer, Trash2, UserPlus, UsersRound, Wallet,
} from 'lucide-react'
import { ActionDialog, type Action } from './actions'
import { BitReceiptDialog } from './bitReceipt'
import { ContactDialog, ContactImportDialog } from './contactDialogs'
import type { Contact } from './contacts'
import { jerusalem } from './format'
import { HandoffDialog } from './handoff'
import { MessagePreview } from './messagePreview'
import { GameLink, LiveGameSummary } from './sharing'
import type { Game, MessageType, Player, Status } from './types'
import { Amount, methodLabels } from './ui'
import type { Mutate, ReadGame } from './useGame'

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

function PlayerCard({ player, buyIn, admin, managesGame = false, handingOff = false, open, editContact, preview, bitReceipt }: {
  player: Player; buyIn: number; admin: boolean; managesGame?: boolean; handingOff?: boolean; open: (action: Action) => void
  editContact?: () => void; preview?: () => void
  bitReceipt?: () => void
}) {
  const exited = player.status === 'EXITED'
  return <article className="panel player-card" aria-label={player.display_name}>
    <div className="player-heading">
      <span className={'avatar ' + (exited ? 'inactive' : '')}>{Array.from(player.name)[0]}</span>
      <div className="player-identity"><h3>{player.display_name}</h3>
        {managesGame && <p className="manager-tag">מנהל המשחק</p>}
        <p className="muted">{exited && player.exited_at ? 'יצא ' + jerusalem(player.exited_at) : player.purchased % buyIn
          ? player.purchases.length + ' ' + (player.purchases.length === 1 ? 'רכישה' : 'רכישות')
          : player.buy_ins + ' ' + (player.buy_ins === 1 ? 'כניסה' : 'כניסות')}</p>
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
      {!!player.bit_paid && <div><span>שולם ב־bit</span><strong><Amount value={player.bit_paid} /></strong></div>}
      <div><span>לתשלום בסיום</span><strong><Amount value={player.deferred} /></strong></div>
    </div>
    {exited && <dl className="exit-values">
      <div><dt>שווי צ׳יפים</dt><dd><Amount value={player.final ?? 0} /></dd></div>
      <div><dt>רווח והפסד</dt><dd className={(player.profit ?? 0) < 0 ? 'danger-text' : 'accent'}><Amount value={player.profit ?? 0} signed /></dd></div>
      <div><dt>יתרה להתחשבנות</dt><dd><Amount value={player.balance ?? 0} signed /></dd></div>
    </dl>}
    {bitReceipt && <div className="contact-actions">
      <button type="button" className="button secondary" onClick={bitReceipt}>קבוצת bit ואישור קבלה</button>
    </div>}
    <details className="purchase-log">
      <summary><span>פירוט רכישות <span className="count">{player.purchases.length}</span></span><ChevronDown size={17} /></summary>
      {player.purchases.length ? <ul>
        {player.purchases.map(purchase => <li key={purchase.id}>
          <div><strong><Amount value={purchase.amount} /></strong><span>{purchase.method === 'BIT' ? 'bit' : methodLabels[purchase.method]} · {jerusalem(purchase.created_at)}</span></div>
          {admin && <div className="log-actions">
            <button type="button" className="button quiet" onClick={() => open({ type: 'edit-purchase', purchase })}>תיקון</button>
            <button type="button" className="icon-button danger-text" aria-label="מחק רכישה" onClick={() => open({ type: 'remove-purchase', purchase })}><Trash2 size={16} /></button>
          </div>}
        </li>)}
      </ul> : <p className="muted">אין רכישות רשומות.</p>}
    </details>
    {(editContact || preview) && <div className="contact-actions">
      {editContact && <button type="button" className="button quiet" onClick={editContact}>עריכת פרטי קשר</button>}
      {preview && <button type="button" className="button secondary" onClick={preview}>
        {player.phone_number ? <><MessageCircle size={17} /> שלח הודעה בוואטסאפ</> : 'הכנת הודעה'}
      </button>}
    </div>}
    {admin && !exited && <div className="player-buttons">
      <button type="button" className="button add-buy" aria-label={'רכישה נוספת עבור ' + player.display_name} disabled={handingOff} onClick={() => open({ type: 'add-purchase', player })}><Plus size={17} /><Amount value={buyIn} /></button>
      <button type="button" className="button secondary" onClick={() => open({ type: 'exit', player })}><LogOut size={16} /> יציאה</button>
    </div>}
  </article>
}

export function Dashboard({ game, mutate, read }: { game: Game; mutate: Mutate; read: ReadGame }) {
  const [dialog, setDialog] = useState<{ action: Action; snapshot: Game; key: number }>()
  const [invite, setInvite] = useState<'link' | 'invitation' | 'status'>()
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [queued, setQueued] = useState<Contact[]>([])
  const [editContact, setEditContact] = useState<string>()
  const [preview, setPreview] = useState<{ playerId: string; type: MessageType; fromAdd?: boolean }>()
  const dialogKey = useRef(0)
  const [handoffOpen, setHandoffOpen] = useState(false)
  const [bitPlayerId, setBitPlayerId] = useState<string>()
  const time = useClock()
  const status = game.status === 'ACTIVE' && Date.parse(game.expires_at) <= time ? 'EXPIRED' : game.status
  const admin = game.role === 'admin'
  const editable = admin && status === 'ACTIVE'
  const active = game.players.filter(player => player.status === 'ACTIVE')
  const exited = game.players.filter(player => player.status === 'EXITED')
  const editingContact = game.players.find(player => player.id === editContact)
  const previewPlayer = game.players.find(player => player.id === preview?.playerId)
  const bitPlayer = game.players.find(player => player.id === bitPlayerId && player.status === 'EXITED')
  const handoff = game.admin_handoff && Date.parse(game.admin_handoff.expires_at) > time ? game.admin_handoff : null
  function showAction(action: Action, snapshot = game) {
    setDialog({ action, snapshot, key: ++dialogKey.current })
  }
  function nextContact(snapshot = game, remaining = queued) {
    const [contact, ...rest] = remaining
    setQueued(rest)
    if (contact) showAction({ type: 'add-player', contact }, snapshot)
    else setDialog(undefined)
  }
  const open = (action: Action) => {
    if (action.type === 'exit' && action.player.id === game.admin_player_id) setHandoffOpen(true)
    else showAction(action)
  }
  function rosterCard(player: Player) {
    return <PlayerCard key={player.id} player={player} buyIn={game.buy_in} admin={editable}
      managesGame={player.id === game.admin_player_id} handingOff={Boolean(handoff) && player.id === game.admin_player_id} open={open}
      editContact={admin && status !== 'EXPIRED' ? () => setEditContact(player.id) : undefined}
      bitReceipt={admin && game.bit_group_url && player.status === 'EXITED' && Boolean(player.bit_debt)
        ? () => setBitPlayerId(player.id) : undefined}
      preview={admin ? () => setPreview({ playerId: player.id, type: status === 'COMPLETED' ? 'final'
        : game.bit_group_url && player.status === 'EXITED' ? 'exit' : 'invitation' }) : undefined} />
  }
  return <main className="shell dashboard">
    <section className="game-heading">
      <div>
        <div className="heading-meta"><StatusPill status={status} />{status === 'ACTIVE' && <span className="muted"><Clock3 size={16} /> {remaining(game.expires_at, time)}</span>}</div>
        <h1>{game.name}</h1>
        <p className="game-buy"><Coins size={18} /> מחיר כניסה <Amount value={game.buy_in} />
          {game.chips_per_buy_in && <span>· {game.chips_per_buy_in.toLocaleString('he-IL')} ז׳יטונים</span>}</p>
      </div>
      <div className="game-actions">
        {status === 'ACTIVE' && <button className="button secondary" type="button" onClick={() => setSummaryOpen(true)}><FileText size={18} /> סיכום ביניים</button>}
        <button className="button secondary" type="button" onClick={() => setInvite(admin ? 'invitation' : 'link')}><Share2 size={18} /> שתף משחק</button>
        {admin && <button className="button secondary" type="button" onClick={() => setInvite('status')}><MessageCircle size={18} /> שתף בקבוצת וואטסאפ</button>}
        {(admin || status === 'COMPLETED') && <a className="button primary" href={'/game/' + game.id + '/settlement'}><Flag size={18} /> {status === 'COMPLETED' ? 'סיכום משחק' : 'סיים משחק'}</a>}
      </div>
    </section>

    <div className="metrics" aria-label="סיכום כספי">
      <Metric label="סך הרכישות" value={<Amount value={game.totals.purchased} />} icon={<Wallet size={21} />} />
      <Metric label="מזומן בקופה" value={<Amount value={game.totals.cash} />} icon={<Banknote size={21} />} tone="emerald" />
      {!!game.totals.bit && <Metric label="רכישות ששולמו ב־bit" value={<Amount value={game.totals.bit} />} icon={<Wallet size={21} />} />}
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
        {editable && <div className="game-actions">
          <button type="button" className="button primary" onClick={() => open({ type: 'add-player' })}><UserPlus size={18} /> הוסף שחקן</button>
          <button type="button" className="button secondary" onClick={() => setImporting(true)}>ייבוא אנשי קשר</button>
        </div>}
      </div>
      {active.length ? <div className="player-grid">{active.map(rosterCard)}</div>
        : <div className="empty panel"><span className="section-icon"><Spade size={23} /></span><h3>אין שחקנים פעילים</h3>{editable && <p>הוסיפו שחקן כדי לרשום את הרכישה הראשונה.</p>}</div>}
    </section>

    <section className="roster" aria-labelledby="exited-title">
      <div className="section-heading"><h2 id="exited-title">שחקנים שיצאו <span className="count">{exited.length}</span></h2></div>
      {exited.length ? <div className="player-grid">{exited.map(rosterCard)}</div>
        : <p className="empty-line">אף שחקן עדיין לא יצא.</p>}
    </section>

    {admin && <div className="management" aria-label="ניהול משחק">
      {status !== 'COMPLETED' && <button className="button secondary" type="button" onClick={() => open({ type: 'extend' })}><Timer size={17} /> הארך משחק</button>}
      <button className="button quiet danger-text" type="button" onClick={() => open({ type: 'delete-game' })}><Trash2 size={17} /> מחק משחק</button>
    </div>}
    {admin && dialog && <ActionDialog key={dialog.key} action={dialog.action} game={dialog.snapshot} mutate={mutate}
      close={() => dialog.action.type === 'add-player' ? nextContact() : setDialog(undefined)}
      onExit={player => { setDialog(undefined); setBitPlayerId(player.id) }}
      onImport={() => { setDialog(undefined); setQueued([]); setImporting(true) }}
      onAdded={(snapshot, sendInvite) => {
        if (sendInvite && snapshot.created_player_id && snapshot.players.some(player => player.id === snapshot.created_player_id)) {
          setDialog(undefined)
          setPreview({ playerId: snapshot.created_player_id, type: 'invitation', fromAdd: true })
        } else nextContact(snapshot)
      }} />}
    {admin && game.bit_group_url && bitPlayer && <BitReceiptDialog game={game} player={bitPlayer} mutate={mutate} close={() => setBitPlayerId(undefined)} />}
    {editable && handoffOpen && <HandoffDialog game={{ ...game, admin_handoff: handoff }} mutate={mutate} close={() => setHandoffOpen(false)} />}
    {editable && importing && <ContactImportDialog game={game} close={() => setImporting(false)}
      accept={contacts => { setImporting(false); nextContact(game, contacts) }} />}
    {admin && editingContact && <ContactDialog game={game} player={editingContact} mutate={mutate} close={() => setEditContact(undefined)} />}
    {admin && preview && previewPlayer && <MessagePreview game={game} player={previewPlayer} initial={preview.type} mutate={mutate} read={read}
      close={() => { setPreview(undefined); if (preview.fromAdd) nextContact() }} />}
    {invite === 'link' && <GameLink game={game} close={() => setInvite(undefined)} />}
    {summaryOpen && status === 'ACTIVE' && <LiveGameSummary game={game} close={() => setSummaryOpen(false)} />}
    {admin && invite && invite !== 'link' && <MessagePreview game={game} initial={invite} mutate={mutate} read={read} close={() => setInvite(undefined)} />}
  </main>
}
