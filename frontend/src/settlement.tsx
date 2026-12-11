import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, CircleAlert, Coins, Flag, MessageCircle, Wallet } from 'lucide-react'
import { ApiError, message } from './api'
import { StatusPill } from './dashboard'
import { agorot, chipCount, chipEstimate, inputMoney, jerusalem } from './format'
import { MessagePreview, communicationLabels } from './messagePreview'
import { ShareButtons, summaryText } from './sharing'
import type { Game } from './types'
import { Amount, Busy, Dialog, ErrorMessage } from './ui'
import type { Mutate, ReadGame } from './useGame'

type Edit = { version: number; fields: Record<string, string> }

function savedEdit(key: string): Edit | undefined {
  try {
    const value = sessionStorage.getItem(key)
    return value ? JSON.parse(value) as Edit : undefined
  } catch {
    return undefined
  }
}

function Transfers({ game }: { game: Game }) {
  const names = new Map(game.players.map(player => [player.id, player.display_name]))
  return <section className="panel settlement-panel">
    <h2><Wallet size={21} /> העברות לביצוע</h2>
    {game.transfers.length ? <ol className="transfer-list">{game.transfers.map(({ source, recipient, amount, via_bit }) => <li key={(source ?? 'cash') + recipient + (via_bit ? 'bit' : '')}>
      <span><strong>{via_bit ? 'קופת bit' : source ? names.get(source) : 'קופת המזומן'}</strong> {via_bit ? 'משלמת ל־' : 'משלם ל־'}<strong>{names.get(recipient)}</strong></span>
      <strong className="accent"><Amount value={amount} /></strong>
    </li>)}</ol> : <p className="muted">אין העברות לביצוע.</p>}
  </section>
}

function SettlementCommunication({ game, mutate, read }: { game: Game; mutate: Mutate; read: ReadGame }) {
  const [selection, setSelection] = useState<string>()
  const player = game.players.find(entry => entry.id === selection)
  return <section className="panel settlement-panel">
    <div className="section-heading">
      <h2><MessageCircle size={21} /> שליחת התחשבנות לשחקנים</h2>
      <button type="button" className="button secondary" onClick={() => setSelection('group')}>שתף בקבוצת וואטסאפ</button>
    </div>
    <ul className="transfer-list communication-list">
      {game.players.map(entry => {
        const balance = (entry.balance ?? 0) + (entry.bit_received ?? 0)
        return <li key={entry.id}>
        <div><strong>{entry.display_name}</strong>
          <div className="muted small">{entry.communication?.final ? communicationLabels[entry.communication.final] : 'טרם נשלח'}</div>
        </div>
        <span>{balance ? <>{balance < 0 ? 'לתשלום ' : 'לקבלה '}<Amount value={Math.abs(balance)} /></> : 'מאוזן'}</span>
        <button type="button" className="button secondary" onClick={() => setSelection(entry.id)}>
          {entry.phone_number ? 'הכנת הודעה אישית' : 'תצוגה והעתקת הודעה'}
        </button>
      </li>})}
    </ul>
    {(player || selection === 'group') && <MessagePreview game={game} player={player}
      initial={player ? 'final' : 'group_final'} mutate={mutate} read={read} close={() => setSelection(undefined)} />}
  </section>
}

export function Settlement({ game, mutate, read }: { game: Game; mutate: Mutate; read: ReadGame }) {
  const storageKey = 'draft:' + game.id
  const complete = game.status === 'COMPLETED'
  const editing = game.role === 'admin' && !complete
  const [edit, setEdit] = useState(() => editing ? savedEdit(storageKey) : undefined)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [finishError, setFinishError] = useState('')
  const savingRef = useRef(false)
  const finishingRef = useRef(false)
  const active = game.players.filter(player => player.status === 'ACTIVE')
  const ratio = game.chips_per_buy_in
  const fields = edit?.fields ?? Object.fromEntries(active.map(player => [
    player.id, ratio ? String(player.final_chip_count ?? '') : player.final === null ? '' : inputMoney(player.final),
  ]))
  const conflict = edit !== undefined && edit.version !== game.version
  const rows = game.players.map(player => {
    const raw = fields[player.id] ?? ''
    const pending = Boolean(edit && editing && player.status === 'ACTIVE')
    const count = pending && ratio ? chipCount(raw) : player.final_chip_count
    const final = !pending ? player.final : ratio
      ? count === null ? null : chipEstimate(count, game.buy_in, ratio) : agorot(raw)
    return { player, final, count, invalid: pending && raw !== '' && final === null }
  })
  const invalid = rows.some(row => row.invalid)
  const missing = rows.some(row => row.final === null)
  const finalTotal = rows.reduce((sum, row) => sum + (row.final ?? 0), 0)
  const difference = ratio ? rows.reduce((sum, row) => sum + (row.count ?? 0), 0) - (game.chip_total ?? 0)
    : finalTotal - game.totals.purchased
  const formattedDifference = ratio ? `${difference > 0 ? '+' : ''}${difference.toLocaleString('he-IL')} ז׳יטונים`
    : <Amount value={difference} signed />
  const canFinish = editing && !edit && game.balanced && !saving
  const dashboardUrl = '/game/' + game.id

  function update(id: string, value: string) {
    const next = { version: edit?.version ?? game.version, fields: { ...fields, [id]: value } }
    setEdit(next)
    setSaveError('')
    sessionStorage.setItem(storageKey, JSON.stringify(next))
  }

  const save = useCallback(async (current: Edit) => {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    try {
      const values: Record<string, number> = {}
      for (const [id, value] of Object.entries(current.fields)) {
        if (value === '') continue
        const parsed = ratio ? chipCount(value) : agorot(value)
        if (parsed === null) throw new ApiError(422, 'יש להזין ערכים תקינים.')
        values[id] = parsed
      }
      const snapshot = await mutate('/settlement/draft', 'PUT', current.version, ratio ? { chip_counts: values } : { values })
      if (snapshot) {
        setEdit(undefined)
        sessionStorage.removeItem(storageKey)
      }
    } catch (error) {
      setSaveError(message(error))
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }, [mutate, ratio, storageKey])

  useEffect(() => {
    if (!editing || !edit || conflict || invalid || saveError || saving) return
    const timer = window.setTimeout(() => void save(edit), 450)
    return () => window.clearTimeout(timer)
  }, [conflict, edit, editing, invalid, save, saveError, saving])

  async function finish() {
    if (!canFinish || finishingRef.current) return
    finishingRef.current = true
    setFinishing(true)
    setFinishError('')
    try {
      await mutate('/complete', 'POST', game.version)
      setConfirm(false)
    } catch (cause) {
      setFinishError(message(cause))
    } finally {
      finishingRef.current = false
      setFinishing(false)
    }
  }

  if (!editing && !complete) return <main className="shell settlement">
    <a className="button secondary" href={dashboardUrl}>חזרה למשחק</a>
    <p className="notice">סיכום המשחק יהיה זמין לאחר אישור ההתחשבנות.</p>
  </main>

  return <main className="shell settlement">
    <a className="back-link" href={dashboardUrl}>חזרה למשחק</a>
    <section className="game-heading">
      <div><StatusPill status={game.status} /><h1>{complete ? 'סיכום משחק' : 'סיום והתחשבנות'}</h1><p className="muted">{game.name}{game.completed_at && ' · ' + jerusalem(game.completed_at)}</p></div>
      {complete && <ShareButtons text={summaryText(game)} label="העתק סיכום" />}
    </section>
    <div className="panel settlement-totals">
      <div><span>סך הרכישות</span><strong><Amount value={game.totals.purchased} /></strong></div>
      <div><span>מזומן בקופה</span><strong className="accent"><Amount value={game.totals.cash} /></strong></div>
      <div><span>סך שווי הצ׳יפים</span><strong><Amount value={finalTotal} /></strong></div>
      <div><span>פער בקופה</span><strong className={difference ? 'danger-text' : ''}>{formattedDifference}</strong></div>
    </div>
    {difference !== 0 ? <p role="alert" className="notice danger"><CircleAlert size={20} /> קיים פער בקופה <strong>{formattedDifference}</strong></p>
      : missing ? <p className="notice"><Coins size={20} /> {ratio ? 'הזינו את מספר הז׳יטונים לכל שחקן, כולל אפס.' : 'הזינו שווי צ׳יפים לכל השחקנים, כולל אפס.'}</p>
      : <p className="notice success"><Check size={19} /> הקופה מאוזנת</p>}
    <section className="panel settlement-panel">
      <div className="section-heading"><h2><Coins size={21} /> שווי צ׳יפים ותוצאות</h2>
        {editing && <span className="muted small" role="status">{saving ? 'שומר טיוטה…' : edit ? 'שינויים ממתינים לשמירה' : 'הטיוטה שמורה'}</span>}
      </div>
      {rows.length ? <div className="settlement-rows">
        {rows.map(({ player, final, count, invalid }) => <article key={player.id} className="settlement-row">
          <div className="settlement-player"><strong>{player.display_name}</strong>{player.status === 'EXITED' && <span className="count">יצא</span>}</div>
          <div><span>סך הרכישות</span><strong><Amount value={player.purchased} /></strong></div>
          <div><span>מזומן</span><strong><Amount value={player.cash} /></strong></div>
          {editing && player.status === 'ACTIVE' ? <label>{ratio ? 'מספר ז׳יטונים' : 'שווי צ׳יפים (₪)'}
            <input aria-label={(ratio ? 'מספר ז׳יטונים עבור ' : 'שווי צ׳יפים עבור ') + player.display_name} inputMode={ratio ? 'numeric' : 'decimal'} dir="ltr" value={fields[player.id] ?? ''}
              aria-invalid={invalid} disabled={saving || finishing || conflict} onChange={event => update(player.id, event.target.value)} />
            {ratio && final !== null && <small>שווי <Amount value={final} /></small>}
          </label> : <div><span>{ratio && count !== null ? `${count.toLocaleString('he-IL')} ז׳יטונים` : 'שווי צ׳יפים'}</span><strong><Amount value={final ?? 0} /></strong></div>}
          <div><span>רווח והפסד</span><strong className={final !== null && final < player.purchased ? 'danger-text' : 'accent'}>{final === null ? '—' : <Amount value={final - player.purchased} signed />}</strong></div>
          <div><span>יתרה להתחשבנות</span><strong>{final === null ? '—' : <Amount value={final - player.deferred} signed />}</strong></div>
        </article>)}
      </div> : <p className="muted">אין שחקנים במשחק.</p>}
      {editing && invalid && <ErrorMessage error={ratio ? 'יש להזין מספר תקין של ז׳יטונים שלמים.' : 'יש להזין סכומים עם עד שתי ספרות אחרי הנקודה.'} />}
      {editing && saveError && <ErrorMessage error={saveError} />}
      {editing && conflict && !saving && <div className="notice danger">
        המשחק עודכן ממכשיר אחר. יש לטעון את הטיוטה העדכנית לפני השמירה.
        <button type="button" className="button secondary" onClick={() => {
          setEdit(undefined)
          setSaveError('')
          sessionStorage.removeItem(storageKey)
        }}>טען טיוטה עדכנית</button>
      </div>}
      {editing && edit && !conflict && !invalid && <button type="button" className="button secondary" disabled={saving} onClick={() => void save(edit)}>שמור טיוטה</button>}
    </section>
    {(complete || canFinish) && <Transfers game={game} />}
    {complete && game.role === 'admin' && <SettlementCommunication game={game} mutate={mutate} read={read} />}
    {editing && <div className="finish-actions">
      <button type="button" className="button primary" disabled={!canFinish} onClick={() => { setConfirm(true); setFinishError('') }}><Flag size={18} /> אישור סיום משחק</button>
    </div>}
    {confirm && editing && <Dialog title="סיום המשחק" close={() => setConfirm(false)} locked={finishing}>
      <p className="muted">לאחר האישור, התוצאות וההעברות יישמרו והמשחק יעבור למצב צפייה.</p>
      <ErrorMessage error={finishError} />
      <div className="dialog-buttons">
        <button type="button" className="button primary" disabled={!canFinish || finishing} onClick={() => void finish()}>{finishing ? <Busy>מסיימים…</Busy> : 'סיים משחק'}</button>
        <button type="button" className="button secondary" disabled={finishing} onClick={() => setConfirm(false)}>ביטול</button>
      </div>
    </Dialog>}
  </main>
}
