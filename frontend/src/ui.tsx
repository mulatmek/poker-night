import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react'
import { LoaderCircle, Spade, X } from 'lucide-react'
import { ApiError } from './api'
import { money } from './format'
import type { Method } from './types'

export function Brand() {
  return <a href="/" className="brand"><span className="brand-icon"><Spade size={18} fill="currentColor" /></span> ערב פוקר</a>
}

export function Amount({ value, signed = false }: { value: number; signed?: boolean }) {
  return <bdi dir="ltr" className="amount">{signed && value > 0 ? '+' : ''}{money(value)}</bdi>
}

export function Busy({ children }: { children: ReactNode }) {
  return <span className="busy" role="status"><LoaderCircle size={17} />{children}</span>
}

export function Dialog({ title, children, close, locked = false }: {
  title: string; children: ReactNode; close: () => void; locked?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [])
  return <dialog ref={dialog} aria-labelledby={id} onCancel={event => {
    event.preventDefault()
    if (!locked) close()
  }}>
    <div className="dialog-heading">
      <h2 id={id}>{title}</h2>
      <button type="button" className="icon-button" aria-label="סגור" disabled={locked} onClick={close}><X size={20} /></button>
    </div>
    {children}
  </dialog>
}

export const methodLabels = { SETTLE_LATER: 'התחשבנות בסוף המשחק', CASH: 'שולם במזומן', BIT: 'שולם ב־bit (אחרי אימות)' }

export function MethodSelect({ value, change, bit = false }: { value: Method; change: (method: Method) => void; bit?: boolean }) {
  return <label>אמצעי תשלום
    <select value={value} onChange={event => change(event.target.value as Method)}>
      <option value="SETTLE_LATER">{methodLabels.SETTLE_LATER}</option>
      <option value="CASH">{methodLabels.CASH}</option>
      {bit && <option value="BIT">{methodLabels.BIT}</option>}
    </select>
  </label>
}

export function ErrorMessage({ error }: { error: string }) {
  return error ? <p role="alert" className="notice danger">{error}</p> : null
}

export function formData(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  return new FormData(event.currentTarget)
}

export function validation(text: string): never {
  throw new ApiError(422, text)
}
