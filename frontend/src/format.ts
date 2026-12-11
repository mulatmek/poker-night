const number = new Intl.NumberFormat('he-IL')
const date = new Intl.DateTimeFormat('he-IL', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Jerusalem',
})

function shekels(amount: number, grouped: boolean) {
  const absolute = BigInt(Math.abs(amount))
  const whole = absolute / 100n
  const fraction = absolute % 100n
  const base = grouped ? number.format(whole) : String(whole)
  const decimal = fraction ? '.' + String(fraction).padStart(2, '0').replace(/0$/, '') : ''
  return (amount < 0 ? '-' : '') + base + decimal
}

export function money(amount: number) {
  return shekels(amount, true) + ' ₪'
}

export function inputMoney(amount: number) {
  return shekels(amount, false)
}

export function signedMoney(amount: number) {
  return (amount > 0 ? '+' : '') + money(amount)
}

export function agorot(value: string): number | null {
  const match = /^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(value.trim())
  if (!match) return null
  const amount = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return amount <= 100_000_000_000 ? amount : null
}

export function chipCount(value: string): number | null {
  const raw = value.trim()
  if (!/^\d{1,12}$/.test(raw)) return null
  const count = Number(raw)
  return count <= 100_000_000_000 ? count : null
}

export function chipEstimate(count: number, buyIn: number, chipsPerBuyIn: number): number | null {
  const size = BigInt(chipsPerBuyIn)
  const value = (BigInt(count) * BigInt(buyIn) + size - 1n) / size
  return value <= 100_000_000_000n ? Number(value) : null
}

export function jerusalem(timestamp: string) {
  return date.format(new Date(timestamp))
}

export async function copy(text: string) {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch { /* Fall through to the selection-based clipboard. */ }
  }
  const input = document.createElement('textarea')
  input.value = text
  input.className = 'clipboard'
  const host = document.querySelector('dialog[open]') ?? document.body
  host.append(input)
  input.select()
  try { return document.execCommand('copy') } finally { input.remove() }
}
