import { useRef, useState } from 'react'
import { message } from './api'
import { agorot, chipCount, chipEstimate, copy, money } from './format'
import type { Game } from './types'
import { Dialog, ErrorMessage, formData } from './ui'
import type { Mutate } from './useGame'
import { openWhatsApp, whatsappUrl } from './whatsapp'

export function HandoffDialog({ game, mutate, close }: { game: Game; mutate: Mutate; close: () => void }) {
  const [issued, setIssued] = useState<{ code: string; recipientId: string }>()
  const [notice, setNotice] = useState('')
  const [showMessage, setShowMessage] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [chips, setChips] = useState('')
  const running = useRef(false)
  const ratio = game.chips_per_buy_in
  const count = chipCount(chips)
  const estimate = ratio && count !== null ? chipEstimate(count, game.buy_in, ratio) : null
  const candidates = game.players.filter(player => player.status === 'ACTIVE' && player.id !== game.admin_player_id)
  const recipient = candidates.find(player => player.id === issued?.recipientId && player.id === game.admin_handoff?.recipient_id)
  const code = recipient ? issued?.code : undefined
  const handoffText = code && recipient ? [
    `היי ${recipient.display_name}, בחרתי בך לקבל את ניהול המשחק ״${game.name}״.`,
    'קישור חד־פעמי לקבלת ניהול: ' + window.location.origin + '/game/' + game.id + '#handoff=' + code,
    'פתחו את הקישור, בחרו סיסמת מנהל חדשה ואשרו את קבלת הניהול.',
  ].join('\n') : ''

  async function send(method: 'POST' | 'DELETE', data?: FormData) {
    if (running.current) return
    running.current = true
    setPending(true)
    setError('')
    try {
      if (method === 'DELETE') {
        await mutate('/admin-handoff', method, game.version)
        close()
        return
      }
      const value = ratio ? estimate : agorot(chips)
      if (value === null) {
        setError(ratio ? 'יש להזין מספר תקין של ז׳יטונים שלמים.' : 'יש להזין שווי צ׳יפים תקין בשקלים.')
        return
      }
      const nextCode = crypto.randomUUID()
      const recipientId = String(data?.get('successor') ?? '')
      await mutate('/admin-handoff', method, game.version, {
        code: nextCode, recipient_id: recipientId,
        ...(ratio ? { final_chip_count: count } : { final_chip_value: value }),
      })
      setIssued({ code: nextCode, recipientId })
      setNotice('')
      setShowMessage(false)
    } catch (cause) {
      setError(message(cause))
    } finally {
      running.current = false
      setPending(false)
    }
  }

  async function shareMessage(phone?: string | null) {
    setError('')
    setNotice('')
    const copying = copy(handoffText).catch(() => false)
    const opened = phone ? openWhatsApp(whatsappUrl('', phone)) : false
    if (await copying) {
      setNotice(opened ? 'ההודעה הועתקה. הדביקו אותה בצ׳אט ושלחו.' : 'ההודעה הועתקה')
      if (phone && !opened) setError('פתיחת וואטסאפ נחסמה. פתחו את הצ׳אט והדביקו את ההודעה ידנית.')
    } else {
      setShowMessage(true)
      setError('אפשר לסמן ולהעתיק את ההודעה מהשדה.')
    }
  }

  return <Dialog title="העברת ניהול ויציאה" close={close} locked={pending}>
    {code ? <>
      <p className="muted">שלחו את הקישור בפרטי ל{recipient?.display_name}. כל מי שמקבל אותו יכול לקבל את הניהול כל עוד הקישור בתוקף.</p>
      <div className="dialog-buttons">
        <button className="button secondary" type="button" onClick={() => void shareMessage()}>העתק הודעת העברה</button>
        {recipient?.phone_number && <button className="button primary" type="button"
          onClick={() => void shareMessage(recipient.phone_number)}>העתק הודעה ופתח בוואטסאפ</button>}
      </div>
      {notice && <p className="muted" role="status">{notice}</p>}
      {showMessage && <label>הודעת העברה<textarea readOnly value={handoffText} onFocus={event => event.currentTarget.select()} /></label>}
      <p className="muted small">הקישור תקף לשימוש אחד במשך 15 דקות. היציאה תירשם כשהשחקן יאשר את קבלת הניהול.</p>
    </> : <>
      <p className="muted">לפני שהמנהל יוצא, שחקן פעיל אחר צריך לקבל את הניהול. שווי הצ׳יפים של המנהל ייכלל בהתחשבנות בסוף המשחק.</p>
      {candidates.length > 0 ? <form onSubmit={event => void send('POST', formData(event))}>
        <fieldset disabled={pending}>
          <label>מי יקבל את הניהול?
            <select name="successor" defaultValue="" required>
              <option value="" disabled>בחירת שחקן</option>
              {candidates.map(player => <option key={player.id} value={player.id}>{player.display_name}</option>)}
            </select>
          </label>
          <label>{ratio ? 'מספר הז׳יטונים של המנהל' : 'שווי הצ׳יפים של המנהל בשקלים'}
            <input name="chips" inputMode={ratio ? 'numeric' : 'decimal'} dir="ltr" required value={chips} onChange={event => setChips(event.target.value)} /></label>
          {estimate !== null && <p className="muted" aria-live="polite">שווי משוער {money(estimate)}</p>}
        </fieldset>
        <div className="dialog-buttons">
          <button type="submit" className="button primary" disabled={pending}>{game.admin_handoff ? 'יצירת קישור חדש' : 'יצירת קישור להעברה'}</button>
        </div>
      </form> : <p className="notice">כדי להעביר את הניהול, צריך לפחות עוד שחקן פעיל אחד.</p>}
    </>}
    <ErrorMessage error={error} />
    {game.admin_handoff && <div className="dialog-buttons">
      <button className="button quiet" type="button" onClick={() => void send('DELETE')} disabled={pending}>בטל העברת ניהול</button>
    </div>}
  </Dialog>
}
