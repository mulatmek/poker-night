import { useRef, useState, type FormEvent } from 'react'
import { Minus, Plus } from 'lucide-react'
import { message } from './api'
import { DuplicatePhone, PhoneField } from './contactDialogs'
import { contactPicker, type Contact } from './contacts'
import { agorot, chipCount, chipEstimate, inputMoney } from './format'
import type { Game, Method, Player, Purchase } from './types'
import type { Mutate } from './useGame'
import { Amount, Busy, Dialog, ErrorMessage, formData, MethodSelect, validation } from './ui'

export type Action =
  | { type: 'add-player'; contact?: Contact }
  | { type: 'extend' | 'delete-game' }
  | { type: 'add-purchase' | 'rename' | 'remove-player' | 'exit' | 'correct-exit' | 'undo-exit'; player: Player }
  | { type: 'edit-purchase' | 'remove-purchase'; purchase: Purchase }

const titles = {
  'add-player': 'הוסף שחקן',
  'add-purchase': 'רכישה נוספת',
  'edit-purchase': 'תיקון רכישה',
  'remove-purchase': 'מחק רכישה',
  'rename': 'ערוך שם שחקן',
  'remove-player': 'מחק שחקן',
  'exit': 'יציאה מהמשחק',
  'correct-exit': 'תיקון שווי צ׳יפים',
  'undo-exit': 'בטל יציאה',
  'extend': 'הארך משחק',
  'delete-game': 'מחק משחק',
}

export function ActionDialog({ action, game, mutate, close, onImport, onAdded, onExit }: {
  action: Action; game: Game; mutate: Mutate; close: () => void
  onImport: () => void; onAdded: (snapshot: Game, invite: boolean) => void
  onExit: (player: Player) => void
}) {
  const [contactName, setContactName] = useState(action.type === 'add-player' ? action.contact?.name ?? '' : '')
  const [phone, setPhone] = useState(action.type === 'add-player' ? action.contact?.phone ?? '' : '')
  const [method, setMethod] = useState<Method>('purchase' in action ? action.purchase.method : 'SETTLE_LATER')
  const [purchaseAmount, setPurchaseAmount] = useState(() =>
    inputMoney(action.type === 'edit-purchase' ? action.purchase.amount : game.buy_in))
  const amount = agorot(purchaseAmount)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  const keys = useRef(new Map<string, string>())
  const purchaseForm = ['add-player', 'add-purchase', 'edit-purchase'].includes(action.type)
  const destructive = ['remove-player', 'remove-purchase', 'delete-game'].includes(action.type)
  const isExit = action.type === 'exit' || action.type === 'correct-exit'
  const player = 'player' in action ? action.player : undefined
  const ratio = game.chips_per_buy_in
  const [chips, setChips] = useState(() => action.type !== 'correct-exit' ? ''
    : ratio ? String(player?.final_chip_count ?? '') : player?.final != null ? inputMoney(player.final) : '')
  const count = chipCount(chips)
  const chipValue = ratio ? count === null ? null : chipEstimate(count, game.buy_in, ratio) : agorot(chips)
  const bitDebt = chipValue === null || !player ? 0 : Math.max(0, player.deferred - chipValue - (player.bit_received ?? 0))
  const nameField = action.type === 'add-player' || action.type === 'rename'
  const confirmation = {
    'remove-player': 'השחקן וכל הרכישות שלו יימחקו.',
    'remove-purchase': 'הרכישה תימחק וסיכומי התשלום יעודכנו.',
    'delete-game': 'המשחק, כל העסקאות וסיכום ההתחשבנות יימחקו לצמיתות.',
    'undo-exit': 'השחקן יחזור לרשימת הפעילים ושווי הצ׳יפים שנשמר ביציאה יאופס.',
    'exit': 'היתרה תיכלל בהתחשבנות בסוף המשחק.',
  } as Record<string, string>

  async function submit(event: FormEvent<HTMLFormElement>) {
    const invite = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'invite'
    const data = formData(event)
    if (running.current) return
    running.current = true
    setPending(true)
    setError('')
    try {
      const playerPath = player ? '/players/' + player.id : '/players'
      if (purchaseForm && !amount) validation('יש להזין סכום רכישה חיובי בשקלים.')
      const purchase = { amount, method }
      const displayName = String(data.get('name') ?? '')
      async function create(path: string, body: unknown) {
        const signature = JSON.stringify(body)
        const key = keys.current.get(signature) ?? crypto.randomUUID()
        keys.current.set(signature, key)
        return await mutate(path, 'POST', game.version, body, key)
      }
      switch (action.type) {
        case 'add-player': {
          const snapshot = await create('/players', { ...purchase, name: displayName, phone_number: phone || null })
          if (snapshot) onAdded(snapshot, invite)
          return
        }
        case 'add-purchase': await create(playerPath + '/purchases', purchase); break
        case 'edit-purchase': await mutate('/purchases/' + action.purchase.id, 'PATCH', game.version, purchase); break
        case 'remove-purchase': await mutate('/purchases/' + action.purchase.id, 'DELETE', game.version); break
        case 'rename': await mutate(playerPath, 'PATCH', game.version, { name: displayName }); break
        case 'remove-player': await mutate(playerPath, 'DELETE', game.version); break
        case 'exit':
        case 'correct-exit': {
          if (chipValue === null) validation(ratio ? 'יש להזין מספר תקין של ז׳יטונים שלמים.' : 'יש להזין שווי צ׳יפים תקין בשקלים.')
          const snapshot = await mutate(playerPath + '/exit', action.type === 'exit' ? 'POST' : 'PATCH', game.version,
            ratio ? { final_chip_count: count } : { final_chip_value: chipValue })
          const exited = snapshot?.players.find(entry => entry.id === player?.id)
          if (snapshot?.bit_group_url && exited?.bit_debt) {
            onExit(exited)
            return
          }
          break
        }
        case 'undo-exit': await mutate(playerPath + '/undo-exit', 'POST', game.version); break
        case 'extend': await mutate('/duration', 'PATCH', game.version, { hours: Number(data.get('hours')) }); break
        case 'delete-game': await mutate('', 'DELETE', game.version); break
      }
      close()
    } catch (cause) {
      setError(message(cause))
    } finally {
      running.current = false
      setPending(false)
    }
  }
  return <Dialog title={titles[action.type]} close={close} locked={pending}>
    {player && <p className="dialog-subtitle">{player.display_name}</p>}
    {confirmation[action.type] && <p className="muted">{confirmation[action.type]}</p>}
    <form onSubmit={submit}>
      <fieldset disabled={pending}>
        {action.type === 'add-player' ? <>
          <label>שם השחקן<input name="name" required maxLength={100} value={contactName} onChange={event => setContactName(event.target.value)} autoFocus /></label>
          <PhoneField phone={phone} change={setPhone} />
          <DuplicatePhone phone={phone} players={game.players} />
          {game.players.some(entry => entry.phone_number) && <label>השתמש בפרטי קשר מרשומה קיימת
            <select value="" onChange={event => {
              const contact = game.players.find(entry => entry.id === event.target.value)
              if (contact) { setContactName(contact.name); setPhone(contact.phone_number ?? '') }
            }}>
              <option value="">בחירת רשומה</option>
              {game.players.filter(entry => entry.phone_number).map(entry => <option key={entry.id} value={entry.id}>{entry.display_name}</option>)}
            </select>
          </label>}
          <button type="button" className="button quiet" onClick={onImport}>
            {contactPicker(navigator, window.isSecureContext) ? 'בחירה מאנשי הקשר / ייבוא' : 'ייבוא אנשי קשר'}
          </button>
        </> : nameField && <label>שם השחקן<input name="name" required maxLength={100} defaultValue={player?.name} autoFocus /></label>}
        {purchaseForm && <>
          <div className="stepper">
            <button type="button" className="icon-button" onClick={() => setPurchaseAmount(inputMoney((amount ?? 0) - game.buy_in))}
              disabled={(amount ?? 0) <= game.buy_in} aria-label="הפחת כניסה"><Minus size={20} /></button>
            <label>סכום רכישה (₪)
              <input name="purchase_amount" dir="ltr" inputMode="decimal" required value={purchaseAmount}
                onChange={event => setPurchaseAmount(event.target.value)} />
            </label>
            <button type="button" className="icon-button" onClick={() => setPurchaseAmount(inputMoney((amount ?? 0) + game.buy_in))}
              disabled={(amount ?? 0) + game.buy_in > 100_000_000_000} aria-label="הוסף כניסה"><Plus size={20} /></button>
          </div>
          {ratio && <p className="muted small">סכום הרכישה צריך להתאים למספר שלם של ז׳יטונים.</p>}
          <MethodSelect value={method} change={setMethod} bit={Boolean(game.bit_group_url)} />
        </>}
        {isExit && <label>{ratio ? 'מספר ז׳יטונים ביציאה' : 'שווי הצ׳יפים בשקלים'}
          <input name="chips" inputMode={ratio ? 'numeric' : 'decimal'} dir="ltr" required value={chips} onChange={event => setChips(event.target.value)} autoFocus /></label>}
        {isExit && ratio && chipValue !== null && <p className="muted" aria-live="polite">שווי משוער <Amount value={chipValue} /></p>}
        {isExit && game.bit_group_url && bitDebt > 0 && <p className="notice">יתרת חוב ביציאה: <Amount value={bitDebt} />. קישור לקבוצת bit יופיע אחרי אישור היציאה.</p>}
        {action.type === 'extend' && <label>שעות להוספה<input name="hours" type="number" min={1} max={8760} required defaultValue={24} dir="ltr" /></label>}
      </fieldset>
      <ErrorMessage error={error} />
      <div className="dialog-buttons">
        <button className={'button ' + (destructive ? 'critical' : 'primary')} disabled={pending}>{pending ? <Busy>שומרים…</Busy> : destructive || action.type === 'add-player' ? titles[action.type] : 'אישור'}</button>
        {action.type === 'add-player' && <button type="submit" value="invite" className="button secondary" disabled={pending}>הוסף שחקן ושלח הזמנה</button>}
        <button type="button" className="button secondary" onClick={close} disabled={pending}>ביטול</button>
      </div>
    </form>
  </Dialog>
}
