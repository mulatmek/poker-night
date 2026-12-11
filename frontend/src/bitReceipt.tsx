import { useRef, useState, type FormEvent } from 'react'
import { message } from './api'
import { agorot, copy, inputMoney, money } from './format'
import type { Game, Player } from './types'
import { Amount, Dialog, ErrorMessage, formData } from './ui'
import type { Mutate } from './useGame'

export function BitReceiptDialog({ game, player, mutate, close }: {
  game: Game; player: Player; mutate: Mutate; close: () => void
}) {
  const [version] = useState(game.version)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const running = useRef(false)
  const debt = Math.max(0, -(player.balance ?? 0))
  const received = player.bit_received ?? 0
  const remaining = debt - received
  const instructions = `${player.display_name}, יתרת החוב שלך היא ${money(remaining)}. אפשר לשלם לקבוצת bit של ${game.bit_custodian}:\n${game.bit_group_url}`

  async function save(event: FormEvent<HTMLFormElement>) {
    const data = formData(event)
    if (running.current || !confirmed) return
    const amount = agorot(String(data.get('amount')))
    if (amount === null || amount > debt) {
      setError('יש להזין סכום תקין שאינו עולה על החוב ביציאה.')
      return
    }
    running.current = true
    setBusy(true)
    setError('')
    try {
      await mutate(`/players/${player.id}/bit-receipt`, 'PUT', version, { amount })
      close()
    } catch (cause) { setError(message(cause)) }
    finally { running.current = false; setBusy(false) }
  }

  return <Dialog title="קבלת כסף בקבוצת bit" close={close} locked={busy}>
    <p><strong>{player.display_name}</strong> · יתרה לתשלום <Amount value={remaining} /></p>
    <p className="muted">בעל הקופה: {game.bit_custodian} · כבר אושר: <Amount value={received} /></p>
    {remaining > 0 && <div className="dialog-buttons">
      <a className="button secondary" href={game.bit_group_url ?? undefined} target="_blank" rel="noreferrer">פתח קבוצת bit</a>
      <button type="button" className="button secondary" onClick={() => {
        void copy(instructions).then(ok => setNotice(ok ? 'הודעת התשלום הועתקה' : 'העתיקו את קישור הקבוצה ידנית.'))
          .catch(() => setNotice('העתיקו את קישור הקבוצה ידנית.'))
      }}>העתק קישור וסכום לשחקן</button>
    </div>}
    <form onSubmit={event => void save(event)}>
      <fieldset disabled={busy}>
        <label>סך הכסף שהתקבל ב־bit (₪)<input name="amount" dir="ltr" inputMode="decimal" required
          defaultValue={received ? inputMoney(received) : ''} /></label>
        <label className="participation-toggle"><input type="checkbox" checked={confirmed}
          onChange={event => setConfirmed(event.target.checked)} /> בדקתי ב־bit שזה הסכום שהתקבל מהשחקן</label>
        <button type="submit" className="button primary" disabled={!confirmed || busy}>אשר קבלה ב־bit</button>
      </fieldset>
    </form>
    <p className="copy-status" role="status">{notice}</p>
    <ErrorMessage error={error} />
  </Dialog>
}
