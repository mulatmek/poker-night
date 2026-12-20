import { useState } from 'react'
import { Check, Copy, Link2, MessageCircle, Share2 } from 'lucide-react'
import { copy, money, signedMoney } from './format'
import type { Game } from './types'
import { Dialog, ErrorMessage } from './ui'
import { whatsappUrl } from './whatsapp'

export function summaryText(game: Game) {
  const names = new Map(game.players.map(player => [player.id, player.display_name]))
  return [
    '♠️ סיכום ערב הפוקר — ' + game.name,
    '',
    '💰 סך הרכישות: ' + money(game.totals.purchased),
    '💵 מזומן בקופה: ' + money(game.totals.cash),
    '',
    '📊 תוצאות המשחק:',
    ...game.players.map(player => player.display_name + ': ' + signedMoney(player.profit ?? 0)),
    '',
    '💸 העברות לביצוע:',
    ...(game.transfers.length ? game.transfers.map(transfer => {
      const payer = transfer.via_bit ? 'קופת bit' : transfer.source ? names.get(transfer.source) : 'קופת המזומן'
      return payer + ' משלם ל־' + names.get(transfer.recipient) + ': ' + money(transfer.amount)
    }) : ['אין העברות לביצוע.']),
    '',
    '✅ הקופה מאוזנת',
  ].join('\n')
}

export function LiveGameSummary({ game, close }: { game: Game; close: () => void }) {
  const players = game.players.map(player => {
    const name = player.display_name + (player.status === 'EXITED' ? ' (יצא מהמשחק)' : '')
    const payments = [
      'מזומן: ' + money(player.cash),
      ...(player.bit_paid ? ['bit: ' + money(player.bit_paid)] : []),
      'לתשלום בסיום: ' + money(player.deferred),
    ]
    return `${name} — רכישות: ${money(player.purchased)} (${payments.join(', ')})`
  })
  const text = [
    'סיכום ביניים — ' + game.name,
    '',
    ...(players.length ? players : ['אין שחקנים רשומים.']),
    '',
    'סך הרכישות במשחק: ' + money(game.totals.purchased),
  ].join('\n')

  return <Dialog title="סיכום ביניים" close={close}>
    <label>סכומים לפי שחקן<textarea rows={8} value={text} readOnly /></label>
    <ShareButtons text={text} label="העתק סיכום" copyOnly />
  </Dialog>
}

export function ShareButtons({ text, label, native = false, copyOnly = false }: {
  text: string; label: string; native?: boolean; copyOnly?: boolean
}) {
  const [feedback, setFeedback] = useState<{ text: string; copied: boolean }>()
  const notice = feedback?.text === text && feedback.copied ? 'הועתק' : ''
  const error = feedback?.text === text && !feedback.copied
    ? 'ההעתקה נכשלה. אפשר לסמן ולהעתיק את הטקסט ידנית.' : ''
  async function clipboard() {
    setFeedback(undefined)
    const copied = await copy(text).catch(() => false)
    setFeedback({ text, copied })
  }
  async function share() {
    try {
      await navigator.share({ text })
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'AbortError') await clipboard()
    }
  }
  return <>
    <div className="share-buttons">
      <button className="button secondary" type="button" onClick={() => void clipboard()}>{notice ? <Check size={17} /> : <Copy size={17} />}{label}</button>
      {!copyOnly && <a className="button primary" href={whatsappUrl(text)} target="_blank" rel="noreferrer"><MessageCircle size={17} /> שתף בוואטסאפ</a>}
      {!copyOnly && native && typeof navigator.share === 'function' && <button className="button secondary" type="button" onClick={() => void share()}><Share2 size={17} /> שיתוף</button>}
    </div>
    <p role="status" className="copy-status">{notice}</p>
    <ErrorMessage error={error} />
    {error && !copyOnly && <textarea value={text} readOnly aria-label="טקסט להעתקה" />}
  </>
}

export function GameLink({ game, close }: { game: Game; close: () => void }) {
  const url = window.location.origin + '/game/' + game.id
  const [notice, setNotice] = useState('')
  return <Dialog title="שתף קישור למשחק" close={close}>
    <label>קישור למשחק<input readOnly dir="ltr" value={url} onFocus={event => event.currentTarget.select()} /></label>
    <button type="button" className="button secondary" onClick={() => {
      void copy(url).then(ok => setNotice(ok ? 'הקישור הועתק' : 'סמנו והעתיקו את הקישור ידנית.')).catch(() => setNotice('סמנו והעתיקו את הקישור ידנית.'))
    }}><Link2 size={17} /> העתק קישור</button>
    <p role="status" className="copy-status">{notice}</p>
  </Dialog>
}
