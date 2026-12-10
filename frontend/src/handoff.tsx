import { useRef, useState } from 'react'
import { message } from './api'
import { agorot, copy } from './format'
import type { Game } from './types'
import { Dialog, ErrorMessage, formData } from './ui'
import type { Mutate } from './useGame'

export function HandoffDialog({ game, mutate, close }: { game: Game; mutate: Mutate; close: () => void }) {
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  const candidates = game.players.filter(player => player.status === 'ACTIVE' && player.id !== game.admin_player_id)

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
      const value = agorot(String(data?.get('chips')))
      if (value === null) {
        setError('יש להזין שווי צ׳יפים תקין בשקלים.')
        return
      }
      const nextCode = crypto.randomUUID()
      await mutate('/admin-handoff', method, game.version, {
        code: nextCode, recipient_id: data?.get('successor'), final_chip_value: value,
      })
      setCode(nextCode)
    } catch (cause) {
      setError(message(cause))
    } finally {
      running.current = false
      setPending(false)
    }
  }

  async function copyCode() {
    try {
      if (await copy(code)) {
        setCopied(true)
        return
      }
    } catch {
      // The read-only field still supports selecting the code manually.
    }
    setError('אפשר לסמן ולהעתיק את הקוד מהשדה.')
  }

  return <Dialog title="העברת ניהול ויציאה" close={close} locked={pending}>
    {code ? <>
      <p className="muted">מסרו את הקוד בפרטי לשחקן שבחרתם. בקישור המשחק עליו לפתוח את מסך ההתחברות, ללחוץ על ״קבלת ניהול״ ולבחור סיסמת מנהל חדשה.</p>
      <div className="dialog-buttons">
        <label>קוד חד־פעמי להעברה<input readOnly dir="ltr" value={code} onFocus={event => event.currentTarget.select()} /></label>
        <button className="button secondary" type="button" onClick={() => void copyCode()}>העתק קוד</button>
        {copied && <span className="muted" role="status">הקוד הועתק</span>}
      </div>
      <p className="muted small">הקוד תקף ל־15 דקות. היציאה תירשם כשהשחקן יאשר את קבלת הניהול.</p>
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
          <label>שווי הצ׳יפים של המנהל בשקלים<input name="chips" inputMode="decimal" dir="ltr" required /></label>
        </fieldset>
        <div className="dialog-buttons">
          <button type="submit" className="button primary" disabled={pending}>{game.admin_handoff ? 'יצירת קוד חדש' : 'יצירת קוד העברה'}</button>
        </div>
      </form> : <p className="notice">כדי להעביר את הניהול, צריך לפחות עוד שחקן פעיל אחד.</p>}
    </>}
    <ErrorMessage error={error} />
    {game.admin_handoff && <div className="dialog-buttons">
      <button className="button quiet" type="button" onClick={() => void send('DELETE')} disabled={pending}>בטל העברת ניהול</button>
    </div>}
  </Dialog>
}
