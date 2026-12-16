import { useEffect, useState, type FormEvent } from 'react'
import { Banknote, CircleCheck, Clock3, KeyRound, Plus, ShieldCheck, Spade, UsersRound } from 'lucide-react'
import { api, message, remember } from './api'
import { agorot, chipCount } from './format'
import { Brand, Busy, ErrorMessage, formData, MethodSelect, validation } from './ui'
import type { Method, Role, Session } from './types'
import { cacheViewerCode } from './viewerCode'

export function Home({ navigate }: { navigate: (path: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState('')
  const [error, setError] = useState('')
  const [participate, setParticipate] = useState(false)
  const [method, setMethod] = useState<Method>('SETTLE_LATER')
  const [bitGroupUrl, setBitGroupUrl] = useState('')
  useEffect(() => {
    const network = new AbortController()
    void api<{ version: string }>('/health', { signal: network.signal })
      .then(result => setVersion(result.version))
      .catch(() => { /* Keep the entry form available while the API is unavailable. */ })
    return () => network.abort()
  }, [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    const data = formData(event)
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const buyIn = agorot(String(data.get('buy_in')))
      if (!buyIn) validation('יש להזין מחיר כניסה חיובי בשקלים.')
      const chipsPerBuyIn = chipCount(String(data.get('chips_per_buy_in')))
      if (!chipsPerBuyIn) validation('יש להזין מספר שלם וחיובי של ז׳יטונים לכניסה.')
      const code = String(data.get('access_code')).trim()
      if (code.length < 4) validation('קוד הכניסה צריך לכלול לפחות ארבעה תווים.')
      const initialAmount = String(data.get('admin_player_amount') ?? '').trim()
      const amount = initialAmount ? agorot(initialAmount) : undefined
      if (participate && initialAmount && !amount) validation('יש להזין סכום רכישה חיובי בשקלים.')
      const response = await api<Session>('/games', { method: 'POST', body: {
        name: data.get('name'), buy_in: buyIn, chips_per_buy_in: chipsPerBuyIn,
        access_code: code, admin_password: data.get('admin_password'),
        hours: Number(data.get('hours')),
        admin_player: participate ? { name: data.get('admin_player_name'), amount, method } : undefined,
        bit_group_url: String(data.get('bit_group_url') ?? '').trim() || undefined,
        bit_custodian: String(data.get('bit_custodian') ?? '').trim() || undefined,
      } })
      remember(response)
      cacheViewerCode(response.game_id, code, 1)
      navigate('/game/' + response.game_id)
    } catch (cause) {
      setError(message(cause))
      setBusy(false)
    }
  }
  return <>
    <header className="topbar"><div className="shell topbar-inner"><Brand /><span className="header-note"><ShieldCheck size={16} /> משחקים פרטיים</span></div></header>
    <main className="shell home-grid">
      <section className="intro" aria-labelledby="intro-title">
        <div className="table-art" aria-hidden="true"><div className="table-center"><Spade size={35} fill="currentColor" /></div></div>
        <div className="intro-content">
          <span className="eyebrow"><span className="status-dot" /> שולחן פרטי לחברים</span>
          <h1 id="intro-title">ערב פוקר</h1>
          <p>כל הרכישות, המזומן וההתחשבנות של הערב במקום אחד.</p>
          <div className="intro-features">
            <span><UsersRound size={17} /> שחקנים ורכישות</span>
            <span><Banknote size={17} /> קופת מזומן</span>
            <span><CircleCheck size={17} /> סגירת חשבון</span>
          </div>
        </div>
      </section>
      <section className="panel entry-panel">
        <div className="section-icon"><Spade size={21} /></div>
        <h2>פתח משחק חדש</h2>
        <p className="muted">בחרו שם וקוד כניסה, ואז שתפו את הקישור עם החברים.</p>
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            <label>שם המשחק<input name="name" placeholder="למשל, פוקר בחמישי" required maxLength={100} /></label>
            <div className="form-columns">
              <label>מחיר כניסה (₪)<input name="buy_in" dir="ltr" defaultValue="50" inputMode="decimal" required /></label>
              <label>ז׳יטונים לכל כניסה<input name="chips_per_buy_in" dir="ltr" defaultValue="50" inputMode="numeric" required /></label>
            </div>
            <label>משך המשחק בשעות<input name="hours" dir="ltr" type="number" min={1} max={8760} defaultValue={24} required /></label>
            <label>קוד כניסה<input name="access_code" minLength={4} maxLength={128} required autoComplete="off" /></label>
            <label>סיסמת מנהל<input name="admin_password" type="password" placeholder="4 ספרות" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} required autoComplete="new-password" /></label>
            <label className="participation-toggle"><input type="checkbox" checked={participate} onChange={event => setParticipate(event.target.checked)} /> אני משתתף גם כשחקן</label>
            {participate && <>
              <label>השם שלי במשחק<input name="admin_player_name" required maxLength={100} /></label>
              <label>סכום רכישה ראשונה (₪)
                <input name="admin_player_amount" dir="ltr" inputMode="decimal" placeholder="מחיר הכניסה" />
              </label>
              <p className="muted small">השאירו ריק כדי להשתמש במחיר הכניסה. סכום מותאם צריך להתאים למספר שלם של ז׳יטונים.</p>
              <MethodSelect value={method} change={setMethod} bit={Boolean(bitGroupUrl.trim())} />
            </>}
            <details className="purchase-log">
              <summary>קבוצת איסוף ב־bit (אופציונלי)</summary>
              <label>קישור לקבוצת bit<input type="url" name="bit_group_url" dir="ltr" maxLength={500} autoComplete="off"
                value={bitGroupUrl} onChange={event => {
                  setBitGroupUrl(event.target.value)
                  if (!event.target.value.trim() && method === 'BIT') setMethod('SETTLE_LATER')
                }} /></label>
              <label>שם בעל קופת bit<input name="bit_custodian" maxLength={100} /></label>
              <p className="muted small">הגדירו בקבוצה סכום פתוח והדביקו את קישור השיתוף שלה.</p>
            </details>
          </fieldset>
          <ErrorMessage error={error} />
          <button className="button primary wide" disabled={busy}>
            {busy ? <Busy>מתחברים לשרת, ייתכן שהשרת מתעורר…</Busy> : <><Plus size={18} /> פתח משחק חדש</>}
          </button>
        </form>
        <a className="button quiet" href="/owner">ניהול כללי</a>
        {version && <p className="muted small">גרסת האפליקציה <bdi dir="ltr">{version}</bdi></p>}
      </section>
    </main>
  </>
}

export function Join({ gameId, joined, initialRole = 'viewer', onBack, handoffCode }: {
  gameId: string; joined: (session: Session) => void; initialRole?: Role; onBack?: () => void; handoffCode?: string
}) {
  const [selectedRole, setRole] = useState<Role | 'handoff'>(initialRole)
  const role = handoffCode ? 'handoff' : selectedRole
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    const data = formData(event)
    setBusy(true)
    setError('')
    try {
      const secret = handoffCode ?? String(data.get('secret'))
      const path = role === 'handoff' ? '/admin-handoff/claim' : '/auth/' + role
      const body = role === 'handoff' ? { code: secret.trim(), admin_password: data.get('new_pin') } : { secret }
      const response = await api<Session>('/games/' + gameId + path, {
        method: 'POST', body,
      })
      remember(response)
      joined(response)
    } catch (cause) {
      setError(message(cause))
    } finally {
      setBusy(false)
    }
  }
  return <div className="shell narrow join-wrap">
    {onBack && <button className="button quiet" disabled={busy} onClick={onBack}>חזרה למשחק</button>}
    <section className="panel entry-panel">
      <div className="section-icon">{role === 'admin' ? <ShieldCheck size={22} /> : <KeyRound size={22} />}</div>
      <h1>{role === 'handoff' ? 'קבלת ניהול' : role === 'admin' ? 'התחבר כמנהל' : 'התחבר למשחק'}</h1>
      {handoffCode ? <p className="muted">בחרו סיסמת מנהל חדשה. תוכלו להשתמש בה כדי להתחבר שוב למשחק.</p>
        : <div className="role-switch" aria-label="סוג התחברות">
        <button type="button" disabled={busy} aria-pressed={role === 'viewer'} onClick={() => { setRole('viewer'); setError('') }}>משתתף</button>
        <button type="button" disabled={busy} aria-pressed={role === 'admin'} onClick={() => { setRole('admin'); setError('') }}>מנהל</button>
        <button type="button" disabled={busy} aria-pressed={role === 'handoff'} onClick={() => { setRole('handoff'); setError('') }}>קבלת ניהול</button>
      </div>}
      <form onSubmit={submit}>
        {!handoffCode && <label>{role === 'handoff' ? 'קוד העברת ניהול' : role === 'admin' ? 'סיסמת מנהל' : 'קוד כניסה'}
          <input key={role} name="secret" type={role === 'admin' ? 'password' : 'text'} required maxLength={128} disabled={busy} autoComplete={role === 'admin' ? 'current-password' : 'off'} dir={role === 'handoff' ? 'ltr' : undefined} />
        </label>}
        {role === 'handoff' && <label>סיסמת מנהל חדשה
          <input name="new_pin" type="password" inputMode="numeric" placeholder="4 ספרות" pattern="[0-9]{4}" maxLength={4} required disabled={busy} autoComplete="new-password" />
        </label>}
        <ErrorMessage error={error} />
        <button className="button primary wide" disabled={busy}>
          {busy ? <Busy>מתחברים לשרת, ייתכן שהשרת מתעורר…</Busy> : role === 'handoff' ? 'אישור קבלת ניהול' : role === 'admin' ? 'התחבר כמנהל' : 'התחבר למשחק'}
        </button>
      </form>
      <p className="muted small"><Clock3 size={15} /> בחיבור הראשון ייתכן שהשרת יתעורר לאחר כדקה.</p>
    </section>
  </div>
}
