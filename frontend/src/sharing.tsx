import { useState } from 'react'
import { Check, Copy, Link2, MessageCircle, Share2 } from 'lucide-react'
import { copy, money, signedMoney, whatsapp } from './format'
import type { Game } from './types'
import { Dialog, ErrorMessage } from './ui'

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
      const payer = transfer.source ? names.get(transfer.source) : 'קופת המזומן'
      return payer + ' משלם ל־' + names.get(transfer.recipient) + ': ' + money(transfer.amount)
    }) : ['אין העברות לביצוע.']),
    '',
    '✅ הקופה מאוזנת',
  ].join('\n')
}

export function ShareButtons({ text, label, native = false }: { text: string; label: string; native?: boolean }) {
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  async function clipboard() {
    setNotice('')
    setError('')
    try {
      if (!(await copy(text))) throw new Error()
      setNotice('הועתק')
    } catch {
      setError('ההעתקה נכשלה. אפשר לסמן ולהעתיק את הטקסט ידנית.')
    }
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
      <a className="button primary" href={whatsapp(text)} target="_blank" rel="noreferrer"><MessageCircle size={17} /> שתף בוואטסאפ</a>
      {native && typeof navigator.share === 'function' && <button className="button secondary" type="button" onClick={() => void share()}><Share2 size={17} /> שיתוף</button>}
    </div>
    <p role="status" className="copy-status">{notice}</p>
    <ErrorMessage error={error} />
    {error && <textarea value={text} readOnly aria-label="טקסט להעתקה" />}
  </>
}

export function Invite({ game, close }: { game: Game; close: () => void }) {
  const url = window.location.origin + '/game/' + game.id
  const [code, setCode] = useState(() => sessionStorage.getItem('code:' + game.id) ?? '')
  const [notice, setNotice] = useState('')
  const text = '♠️ ' + game.name + '\n' + url + '\nקוד כניסה: ' + code.trim()
  return <Dialog title="שתף קישור למשחק" close={close}>
    <label>קישור למשחק<input readOnly dir="ltr" value={url} onFocus={event => event.currentTarget.select()} /></label>
    <button type="button" className="button secondary" onClick={() => {
      void copy(url).then(ok => setNotice(ok ? 'הקישור הועתק' : 'סמנו והעתיקו את הקישור ידנית.')).catch(() => setNotice('סמנו והעתיקו את הקישור ידנית.'))
    }}><Link2 size={17} /> העתק קישור</button>
    <p role="status" className="copy-status">{notice}</p>
    <label>קוד כניסה לשיתוף<input value={code} maxLength={128} onChange={event => {
      setCode(event.target.value)
      sessionStorage.setItem('code:' + game.id, event.target.value)
    }} /></label>
    {code.trim().length >= 4 ? <ShareButtons text={text} label="העתק הזמנה" native /> : <p className="muted">הזינו את קוד המשתתפים כדי לכלול אותו בהזמנה.</p>}
  </Dialog>
}
