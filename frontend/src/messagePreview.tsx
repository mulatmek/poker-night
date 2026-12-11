import { useEffect, useState, type FormEvent } from 'react'
import { Copy, MessageCircle, Share2 } from 'lucide-react'
import { message } from './api'
import { DuplicatePhone } from './contactDialogs'
import { copy, money } from './format'
import { summaryText } from './sharing'
import type { CommunicationStatus, Game, MessageType, Player } from './types'
import { Dialog, ErrorMessage, formData } from './ui'
import type { Mutate, ReadGame } from './useGame'
import { cacheViewerCode, currentViewerCode } from './viewerCode'
import { invitationMessage, nativeShare, openWhatsApp, whatsappUrl } from './whatsapp'

type Kind = MessageType | 'status' | 'group_final'
const labels: Record<Kind, string> = {
  invitation: 'הזמנה למשחק',
  purchases: 'סיכום רכישות אישי',
  account: 'מצב חשבון נוכחי',
  exit: 'סיכום יציאה',
  final: 'התחשבנות סופית אישית',
  custom: 'הודעה מותאמת',
  status: 'מצב המשחק',
  group_final: 'סיכום המשחק',
}
const statuses = { ACTIVE: 'פעיל', EXPIRED: 'פג תוקף', COMPLETED: 'הסתיים' }
export const communicationLabels = { OPENED: 'וואטסאפ נפתח', SENT: 'סומן כנשלח' }

export function MessagePreview({ game, player, initial, mutate, read, close }: {
  game: Game; player?: Player; initial: Kind; mutate: Mutate; read: ReadGame; close: () => void
}) {
  const [kind, setKind] = useState<Kind>(initial)
  const [edited, setEdited] = useState<{ key: string; text: string }>()
  const [preview, setPreview] = useState<{ key: string; text: string }>()
  const [aggregate, setAggregate] = useState(false)
  const [codeAttempt, setCodeAttempt] = useState('')
  const [verified, setVerified] = useState<{ code: string; version: number }>()
  const [reset, setReset] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [groupDraft, setGroupDraft] = useState<{ value: string; version: number }>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const url = window.location.origin + '/game/' + game.id
  const viewerCode = verified && verified.version === game.viewer_code_version
    ? verified.code : currentViewerCode(game.id, game.viewer_code_version)
  const playerId = player?.id
  const canUpdateStatus = Boolean(player && game.status !== 'EXPIRED')
  const types: Kind[] = player
    ? ['invitation', 'purchases', 'account', ...(player.status === 'EXITED' ? ['exit'] as const : []),
      ...(game.status === 'COMPLETED' ? ['final'] as const : []), 'custom']
    : ['invitation', 'status', ...(game.status === 'COMPLETED' ? ['group_final'] as const : [])]
  const financial = Boolean(playerId && ['purchases', 'account', 'exit', 'final'].includes(kind))
  const receipts = kind === 'final' || kind === 'exit'
    ? game.players.filter(entry => entry.bit_received).map(entry => `${entry.id}:${entry.bit_received}`).join(',') : ''
  const previewKey = `${kind}/${playerId ?? ''}/${aggregate}/${receipts}/${kind === 'exit' ? game.status : ''}`
  const linkedCount = player?.contact_identity_id
    ? game.players.filter(entry => entry.contact_identity_id === player.contact_identity_id).length : 0

  useEffect(() => {
    if (!financial) return
    const controller = new AbortController()
    void read<{ message: string }>('/messages/preview', {
      player_id: playerId, message_type: kind, include_linked: aggregate,
    }, controller.signal).then(result => {
      if (!controller.signal.aborted) setPreview({ key: previewKey, text: result.message })
    }).catch(cause => {
      if (!controller.signal.aborted) setError(message(cause))
    })
    return () => controller.abort()
  }, [aggregate, financial, kind, playerId, previewKey, read])

  let template = ''
  if (kind === 'invitation' && viewerCode) {
    template = invitationMessage({
      name: game.name, buyIn: game.buy_in, url, code: viewerCode, group: game.whatsapp_group_invite_url,
    }, player?.name)
  }
  if (kind === 'status') template = [
    '♠️ ' + game.name,
    'מצב המשחק: ' + statuses[game.status],
    'שחקנים פעילים: ' + game.players.filter(entry => entry.status === 'ACTIVE').length,
    'סך הרכישות: ' + money(game.totals.purchased), url,
  ].join('\n')
  if (kind === 'group_final') template = summaryText(game) + '\n' + url
  if (financial && preview?.key === previewKey) template = preview.text
  const entryPurchase = player?.purchases[0]
  const bitDue = kind === 'invitation' && entryPurchase?.method === 'SETTLE_LATER' ? entryPurchase.amount
    : kind === 'exit' ? Math.max(0, (player?.bit_debt ?? 0) - (player?.bit_received ?? 0)) : 0
  const bitUrl = game.role === 'admin' && bitDue > 0 ? game.bit_group_url : undefined
  if (template && bitUrl) {
    const instructions = kind === 'invitation'
      ? `אם בחרת לשלם בכניסה, אפשר להעביר ${money(bitDue)} לקבוצת bit של ${game.bit_custodian}.`
      : `אפשר להעביר ${money(bitDue)} לקופת bit של ${game.bit_custodian}, שיטפל בחלוקה, או לשלם ישירות לשחקנים לפי ${game.status === 'COMPLETED' ? 'פירוט ההעברות שלמעלה' : 'הפירוט שיישלח בסיום המשחק'}.`
    template += `\n\n${instructions}\n${bitUrl}`
  }
  const text = edited?.key === previewKey ? edited.text : template
  const containsBitLink = Boolean(bitUrl && text.includes(bitUrl))
  const validInvitation = kind !== 'invitation' || Boolean(viewerCode && text.includes('קוד כניסה: ' + viewerCode) && text.includes(url))
  const ready = Boolean(text.trim() && validInvitation)
  const currentStatus = player?.communication?.[kind as MessageType]

  function choose(next: Kind) {
    setKind(next)
    setEdited(undefined)
    setPreview(undefined)
    setAggregate(false)
    setError('')
    setNotice('')
  }

  async function confirmCode(event: FormEvent<HTMLFormElement>) {
    formData(event)
    const value = codeAttempt.trim()
    setBusy(true)
    setError('')
    try {
      let version: number | undefined
      if (reset) {
        const snapshot = await mutate('/viewer-code', 'PATCH', game.version, { access_code: value, confirmed })
        version = snapshot?.viewer_code_version
      } else version = (await read<{ version: number }>('/viewer-code/verify', { secret: value })).version
      if (version !== undefined) {
        cacheViewerCode(game.id, value, version)
        setVerified({ code: value, version })
        setEdited(undefined)
        setCodeAttempt('')
        setReset(false)
        setConfirmed(false)
      }
    } catch (cause) {
      setError(message(cause))
    } finally { setBusy(false) }
  }

  async function saveGroup(event: FormEvent<HTMLFormElement>) {
    formData(event)
    if (!groupDraft) return
    setBusy(true)
    setError('')
    try {
      await mutate('/whatsapp-group', 'PATCH', groupDraft.version, { url: groupDraft.value || null })
      setGroupDraft(undefined)
      setEdited(undefined)
      setNotice('קישור הקבוצה עודכן')
    } catch (cause) { setError(message(cause)) }
    finally { setBusy(false) }
  }

  async function mark(status: CommunicationStatus) {
    if (!canUpdateStatus || busy) return
    setBusy(true)
    try {
      await mutate('/communication-events', 'POST', game.version, { player_id: playerId, message_type: kind, status })
      if (status === 'SENT') setNotice('סומן כנשלח באופן ידני')
    } catch (cause) { setError(message(cause)) }
    finally { setBusy(false) }
  }

  async function launch() {
    setError('')
    const copying = containsBitLink ? copy(text).catch(() => false) : undefined
    const opened = openWhatsApp(whatsappUrl(containsBitLink ? '' : text, player?.phone_number))
    if (opened && player) void mark('OPENED')
    if (copying && !(await copying)) setError('אפשר לסמן ולהעתיק את ההודעה מהתצוגה המקדימה.')
    else if (!opened) setError('פתיחת וואטסאפ נחסמה. אפשר להעתיק את ההודעה ולשלוח ידנית.')
    else setNotice(copying ? 'ההודעה הועתקה. הדביקו אותה בצ׳אט ושלחו.' : 'וואטסאפ נפתח')
  }

  async function clipboard() {
    try {
      if (await copy(text)) { setNotice('הודעה הועתקה'); return }
    } catch { /* The message remains selectable in the editor. */ }
    setError('אפשר לסמן ולהעתיק את הטקסט מתצוגת ההודעה.')
  }

  async function share() {
    const result = await nativeShare(text, navigator.share?.bind(navigator))
    if (result === 'fallback') launch()
  }

  return <Dialog title={player ? 'הודעה פרטית' : 'שתף בקבוצת וואטסאפ'} close={close} locked={busy}>
    {player && <div className="dialog-recipient">
      <strong>{player.display_name}</strong>
      <span className="muted" dir={player.phone_number ? 'ltr' : undefined}>{player.phone_number ?? 'ללא מספר טלפון'}</span>
    </div>}
    {kind === 'invitation' && player?.phone_number && <DuplicatePhone phone={player.phone_number} players={game.players} exclude={player.id} />}
    <label>סוג הודעה<select value={kind} onChange={event => choose(event.target.value as Kind)}>
      {types.map(type => <option key={type} value={type}>{labels[type]}</option>)}
    </select></label>
    {kind === 'final' && linkedCount > 1 && <label className="participation-toggle"><input type="checkbox" checked={aggregate}
      onChange={event => { setAggregate(event.target.checked); setEdited(undefined); setPreview(undefined); setError('') }} /> כלול רשומות שקושרו לאותו אדם</label>}
    {kind === 'invitation' && (!viewerCode || reset) && <form onSubmit={event => void confirmCode(event)}>
      <label>{reset ? 'קוד כניסה חדש' : 'קוד הכניסה למשחק'}
        <input type="password" autoComplete="off" value={codeAttempt} onChange={event => setCodeAttempt(event.target.value)}
          minLength={4} maxLength={128} required disabled={busy} />
      </label>
      {reset && <label className="participation-toggle"><input type="checkbox" required checked={confirmed}
        onChange={event => setConfirmed(event.target.checked)} /> אני מאשר לנתק צופים ולבטל את הקוד הקודם</label>}
      <button className="button secondary" disabled={busy}>{reset ? 'אפס קוד כניסה' : 'אמת קוד כניסה'}</button>
    </form>}
    {kind === 'invitation' && !reset && game.status !== 'EXPIRED' && <button className="button quiet" type="button"
      onClick={() => { setReset(true); setCodeAttempt(''); setError('') }}>קביעת קוד כניסה חדש</button>}
    {!player && <details className="purchase-log">
      <summary>קישור הזמנה לקבוצת הוואטסאפ</summary>
      {game.whatsapp_group_invite_url && <a href={game.whatsapp_group_invite_url} className="button secondary" target="_blank" rel="noreferrer">פתח קישור לקבוצה</a>}
      {game.status === 'ACTIVE' && <form onSubmit={event => void saveGroup(event)}>
        <label>קישור הזמנה לקבוצת הוואטסאפ<input type="url" dir="ltr" placeholder="https://chat.whatsapp.com/…" maxLength={300}
          value={groupDraft?.value ?? game.whatsapp_group_invite_url ?? ''} disabled={busy} onChange={event => {
            setGroupDraft({ value: event.target.value, version: groupDraft?.version ?? game.version })
          }} /></label>
        <button className="button secondary" disabled={busy || !groupDraft}>שמור קישור לקבוצה</button>
      </form>}
    </details>}
    {(kind !== 'invitation' || viewerCode) && !reset && <label>תצוגה מקדימה<textarea rows={8}
      value={text} placeholder={financial ? 'טוען את סיכום המשחק…' : 'כתבו כאן הודעה'} maxLength={8000}
      onChange={event => setEdited({ key: previewKey, text: event.target.value })} /></label>}
    {viewerCode && !validInvitation && <p className="notice">יש לכלול בהזמנה את קוד הכניסה ואת קישור המשחק.</p>}
    {player && <p className="muted small">{currentStatus ? communicationLabels[currentStatus] : 'טרם נשלח'}</p>}
    {!player && <p className="muted small">בחרו את קבוצת הוואטסאפ ושלחו את ההודעה בעצמכם.</p>}
    <div className="dialog-buttons">
      {(!player || player.phone_number) && <button type="button" className="button primary" disabled={!ready || busy || reset}
        onClick={() => void launch()}><MessageCircle size={17} /> {containsBitLink ? 'העתק הודעה ופתח בוואטסאפ' : 'פתח בוואטסאפ'}</button>}
      {!player && typeof navigator.share === 'function' && <button type="button" className="button secondary"
        disabled={!ready || busy || reset} onClick={() => void share()}><Share2 size={17} /> שיתוף</button>}
      <button type="button" className="button secondary" disabled={!ready || busy || reset} onClick={() => void clipboard()}><Copy size={17} /> העתק הודעה</button>
      {canUpdateStatus && currentStatus !== 'SENT' && <button type="button" className="button quiet" disabled={!ready || busy || reset}
        onClick={() => void mark('SENT')}>סמן כנשלח</button>}
    </div>
    <p className="copy-status" role="status">{notice}</p>
    <ErrorMessage error={error} />
  </Dialog>
}
