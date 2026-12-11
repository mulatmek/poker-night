export type Contact = { name: string; phone: string }
export type ImportedContact = { name: string; phones: string[] }
type BrowserContact = { name?: string[]; tel?: string[] }
type ContactSelection = { select: (properties: string[], options: { multiple: boolean }) => Promise<BrowserContact[]> }

export const contactLimit = 100
export const vcfSizeLimit = 1024 * 1024

export function phoneKey(value: string) {
  const digits = value.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('00')) return digits.slice(2)
  return digits.startsWith('0') ? '972' + digits.slice(1) : digits
}

export function contactPicker(browser: Navigator, secure: boolean): ContactSelection | undefined {
  if (!secure) return undefined
  const picker = (browser as Navigator & { contacts?: ContactSelection }).contacts
  return typeof picker?.select === 'function' ? picker : undefined
}

export async function pickContacts(picker: ContactSelection): Promise<ImportedContact[]> {
  const contacts = await picker.select(['name', 'tel'], { multiple: true })
  return contacts.slice(0, contactLimit).map(entry => ({
    name: entry.name?.[0] ?? '',
    phones: [...new Set(entry.tel ?? [])],
  }))
}

function decode(value: string, options: string, flattenName: boolean): string {
  let text = value
  if (/ENCODING=QUOTED-PRINTABLE/i.test(options)) {
    const charset = /CHARSET="?([\w-]+)/i.exec(options)?.[1] ?? 'utf-8'
    const bytes = Uint8Array.from(Array.from(text.replace(/=([0-9A-F]{2})/gi, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)))), char => char.charCodeAt(0))
    try {
      text = new TextDecoder(charset).decode(bytes)
    } catch {
      text = new TextDecoder().decode(bytes)
    }
  }
  const decoded = (flattenName ? text.replace(/(?<!\\);/g, ' ') : text)
    .replace(/\\[nN]/g, ' ').replace(/\\([,;\\])/g, '$1')
  return Array.from(decoded, char => char.charCodeAt(0) < 32 ? ' ' : char).join('').trim()
}

export function parseVcf(fileText: string): ImportedContact[] {
  const lines = fileText.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)
  const unfolded: string[] = []
  for (const line of lines) {
    const last = unfolded.at(-1)
    if (last?.endsWith('=') && /ENCODING=QUOTED-PRINTABLE/i.test(last)) {
      unfolded[unfolded.length - 1] = last.slice(0, -1) + line.trimStart()
    } else if (last !== undefined && /^[ \t]/.test(line)) {
      unfolded[unfolded.length - 1] = last + line.slice(1)
    } else unfolded.push(line)
  }

  const contacts: ImportedContact[] = []
  let current: (ImportedContact & { fallback: string }) | undefined
  for (const line of unfolded) {
    if (/^BEGIN:VCARD$/i.test(line.trim())) {
      current = { name: '', fallback: '', phones: [] }
      continue
    }
    if (!current) continue
    if (/^END:VCARD$/i.test(line.trim())) {
      if (current.name || current.fallback || current.phones.length) {
        contacts.push({ name: current.name || current.fallback, phones: [...new Set(current.phones)] })
        if (contacts.length >= contactLimit) break
      }
      current = undefined
      continue
    }
    const split = line.indexOf(':')
    if (split < 0) continue
    const options = line.slice(0, split)
    const key = options.split(';')[0].split('.').at(-1)?.toUpperCase()
    if (key === 'FN' || key === 'N' || key === 'TEL') {
      const value = decode(line.slice(split + 1), options, key === 'N')
      if (key === 'FN') current.name = value
      if (key === 'N') current.fallback = value.replace(/\s+/g, ' ')
      if (key === 'TEL' && value) current.phones.push(value.replace(/^tel:/i, ''))
    }
  }
  return contacts
}
