import { useState, type ChangeEvent, type FormEvent } from 'react'
import { message } from './api'
import { contactLimit, contactPicker, parseVcf, phoneKey, pickContacts, vcfSizeLimit, type Contact, type ImportedContact } from './contacts'
import type { Game, Player } from './types'
import { Dialog, ErrorMessage, formData } from './ui'
import type { Mutate } from './useGame'

export function PhoneField({ phone, change }: { phone: string; change: (value: string) => void }) {
  return <label>מספר טלפון (אופציונלי)<input type="tel" dir="ltr" autoComplete="off" maxLength={64}
    value={phone} onChange={event => change(event.target.value)} placeholder="050-1234567" /></label>
}

export function DuplicatePhone({ phone, players, exclude }: { phone: string; players: Player[]; exclude?: string }) {
  const key = phoneKey(phone)
  const matches = key ? players.filter(player => player.id !== exclude && player.phone_number && phoneKey(player.phone_number) === key) : []
  return matches.length > 0
    ? <p className="notice">המספר כבר מופיע אצל {matches.map(player => player.display_name).join(', ')}. בדקו אם כבר נשלחה הזמנה.</p>
    : null
}

type Candidate = Contact & { phones: string[]; selected: boolean }

export function ContactImportDialog({ game, accept, close }: {
  game: Game; accept: (contacts: Contact[]) => void; close: () => void
}) {
  const picker = contactPicker(navigator, window.isSecureContext)
  const [rows, setRows] = useState<Candidate[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function preview(items: ImportedContact[]) {
    setRows(items.map(item => ({ name: item.name, phone: item.phones[0] ?? '', phones: item.phones, selected: false })))
  }

  async function selectNative() {
    if (!picker) return
    setError('')
    setBusy(true)
    try {
      const items = await pickContacts(picker)
      if (items.length) preview(items)
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
        setError('לא ניתן לבחור אנשי קשר במכשיר זה. אפשר לייבא קובץ VCF או להזין ידנית.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    setError('')
    setRows([])
    if (!file.name.toLowerCase().endsWith('.vcf') || file.size > vcfSizeLimit) {
      setError('בחרו קובץ VCF עד 1 מגה־בייט.')
      return
    }
    setBusy(true)
    try {
      const contacts = parseVcf(await file.text())
      if (!contacts.length) setError('לא נמצאו אנשי קשר תקינים בקובץ.')
      else preview(contacts)
    } catch {
      setError('לא ניתן לקרוא את קובץ אנשי הקשר.')
    } finally {
      setBusy(false)
    }
  }

  function edit(index: number, patch: Partial<Candidate>) {
    setRows(items => items.map((item, position) => position === index ? { ...item, ...patch } : item))
  }

  const selected = rows.filter(row => row.selected)
  return <Dialog title="ייבוא אנשי קשר" close={close} locked={busy}>
    <p className="muted">בחרו רק אנשי קשר שמותר לכם להשתמש בפרטיהם. כל שחקן ורכישה יאושרו בנפרד.</p>
    {picker && <button type="button" className="button secondary" disabled={busy} onClick={() => void selectNative()}>בחירה מאנשי הקשר</button>}
    <label>ייבוא קובץ VCF<input type="file" accept=".vcf,text/vcard,text/x-vcard" disabled={busy} onChange={event => void selectFile(event)} /></label>
    {rows.length >= contactLimit && <p className="muted">מוצגים עד {contactLimit} אנשי קשר בכל ייבוא.</p>}
    <ErrorMessage error={error} />
    {rows.length > 0 && <form onSubmit={event => {
      event.preventDefault()
      accept(selected.map(({ name, phone }) => ({ name: name.trim(), phone })))
    }}>
      <div className="contact-import-list">
        {rows.map((row, index) => <fieldset className="contact-candidate" key={index}>
          <label className="participation-toggle"><input type="checkbox" checked={row.selected}
            onChange={event => edit(index, { selected: event.target.checked })} />{row.name || 'איש קשר ' + (index + 1)}</label>
          {row.selected && <>
            <label>שם השחקן<input value={row.name} maxLength={100} required onChange={event => edit(index, { name: event.target.value })} /></label>
            {row.phones.length > 1 && <label>מספרים שנמצאו
              <select value={row.phones.includes(row.phone) ? row.phone : ''} onChange={event => edit(index, { phone: event.target.value })}>
                <option value="">הזנה ידנית או ללא מספר</option>
                {row.phones.map(phone => <option key={phone}>{phone}</option>)}
              </select>
            </label>}
            <PhoneField phone={row.phone} change={phone => edit(index, { phone })} />
            <DuplicatePhone phone={row.phone} players={game.players} />
          </>}
        </fieldset>)}
      </div>
      <button className="button primary" disabled={busy || !selected.length || selected.some(item => !item.name.trim())}>המשך לאישור שחקנים</button>
    </form>}
  </Dialog>
}

export function ContactDialog({ game, player, mutate, close }: {
  game: Game; player: Player; mutate: Mutate; close: () => void
}) {
  const [phone, setPhone] = useState(player.phone_number ?? '')
  const [version] = useState(game.version)
  const linked = game.players.filter(entry => entry.id !== player.id && player.contact_identity_id && entry.contact_identity_id === player.contact_identity_id)
  const [link, setLink] = useState(linked[0]?.id ?? '')
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const changed = link !== (linked[0]?.id ?? '')

  async function submit(event: FormEvent<HTMLFormElement>) {
    formData(event)
    setBusy(true)
    setError('')
    try {
      await mutate('/players/' + player.id + '/contact', 'PATCH', version, {
        phone_number: phone, ...(changed ? { link_to_player_id: link || null, confirm_identity: link ? confirmed : null } : {}),
      })
      close()
    } catch (cause) {
      setError(message(cause))
    } finally { setBusy(false) }
  }

  return <Dialog title="עריכת פרטי קשר" close={close} locked={busy}>
    <p className="dialog-subtitle">{player.display_name}</p>
    <form onSubmit={event => void submit(event)}>
      <fieldset disabled={busy}>
        <PhoneField phone={phone} change={setPhone} />
        <DuplicatePhone phone={phone} players={game.players} exclude={player.id} />
        {game.players.length > 1 && <label>קישור לרשומה נוספת של אותו אדם
          <select value={link} onChange={event => { setLink(event.target.value); setConfirmed(false) }}>
            <option value="">ללא קישור</option>
            {game.players.filter(entry => entry.id !== player.id).map(entry => <option key={entry.id} value={entry.id}>{entry.display_name}</option>)}
          </select>
        </label>}
        {linked.length > 0 && <p className="muted">רשומות מקושרות: {linked.map(entry => entry.display_name).join(', ')}</p>}
        {changed && link && <label className="participation-toggle"><input type="checkbox" checked={confirmed} required
          onChange={event => setConfirmed(event.target.checked)} /> אני מאשר שהרשומות שייכות לאותו אדם</label>}
      </fieldset>
      <ErrorMessage error={error} />
      <button className="button primary" disabled={busy || Boolean(changed && link && !confirmed)}>שמור פרטי קשר</button>
    </form>
  </Dialog>
}
