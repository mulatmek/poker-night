import assert from 'node:assert/strict'
import { test } from 'node:test'
import { contactPicker, parseVcf, phoneKey, pickContacts } from '../../src/contacts.ts'
import { invitationMessage, nativeShare, openWhatsApp, whatsappUrl } from '../../src/whatsapp.ts'
import { cacheViewerCode, currentViewerCode, forgetViewerCode } from '../../src/viewerCode.ts'

test('Click to Chat safely encodes Hebrew and emoji', () => {
  const text = '♠️ היי דני! קוד: 4826 & המשחק מתחיל'
  const direct = new URL(whatsappUrl(text, '+972501234567'))
  assert.equal(direct.origin, 'https://wa.me')
  assert.equal(direct.pathname, '/972501234567')
  assert.equal(direct.searchParams.get('text'), text)
  assert.equal(new URL(whatsappUrl(text)).pathname, '/')
  assert.throws(() => whatsappUrl(text, '+97250?text=spoof'))
  assert.throws(() => whatsappUrl(text, '050-1234567'))
})

test('invitation has the configured values and no administrator data', () => {
  const input = { name: 'משחק', buyIn: 5025, url: 'https://example.test/game/sample', code: '4826' }
  const invitation = invitationMessage(input, 'דני')
  assert.match(invitation, /היי דני/)
  assert.match(invitation, /50\.25 ₪/)
  assert.match(invitation, /קוד כניסה: 4826/)
  assert.ok(invitation.includes(input.url))
  assert.doesNotMatch(invitation, /admin|סיסמת מנהל/)
})

test('contact picker requests only selected names and numbers', async () => {
  const unsupported = {} as Navigator
  assert.equal(contactPicker(unsupported, true), undefined)
  const browser = { contacts: { async select(fields: string[], options: { multiple: boolean }) {
    assert.deepEqual(fields, ['name', 'tel'])
    assert.equal(options.multiple, true)
    return [{ name: ['נועה'], tel: ['0501000000', '0501000000'] }]
  } } } as unknown as Navigator
  assert.equal(contactPicker(browser, false), undefined)
  assert.deepEqual(await pickContacts(contactPicker(browser, true)!), [{ name: 'נועה', phones: ['0501000000'] }])
})

test('phone formatting differences still produce the same duplicate warning key', () => {
  assert.equal(phoneKey('050-1234567'), phoneKey('+972 50 1234567'))
  assert.equal(phoneKey('00972501234567'), phoneKey('972501234567'))
})

test('vCards handle folded lines, encoded Hebrew, multiple numbers, and absent phones', () => {
  assert.deepEqual(parseVcf([
    'BEGIN:VCARD', 'VERSION:2.1', 'FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D7=A0=D7=95=',
    '=D7=A2=D7=94', 'TEL;CELL:050-1234567', 'item1.TEL;VALUE=uri:tel:+12025550103', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:3.0', 'FN:אור', '  לוי', 'END:VCARD',
  ].join('\r\n')), [{ name: 'נועה', phones: ['050-1234567', '+12025550103'] }, { name: 'אור לוי', phones: [] }])
  assert.deepEqual(parseVcf('invalid text'), [])
})

test('sharing fallback and cancellation do not claim delivery', async () => {
  assert.equal(await nativeShare('הזמנה'), 'fallback')
  assert.equal(await nativeShare('הזמנה', async () => { throw new DOMException('cancelled', 'AbortError') }), 'cancelled')
  assert.equal(await nativeShare('הזמנה', async data => { assert.equal(data.text, 'הזמנה') }), 'shared')
  assert.equal(openWhatsApp('https://wa.me/', () => null), false)
  let address = ''
  const popup = { opener: {}, location: { replace(url: string) { address = url } } } as unknown as Window
  assert.equal(openWhatsApp('https://wa.me/', () => popup), true)
  assert.equal(popup.opener, null)
  assert.equal(address, 'https://wa.me/')
})

test('the in-memory code applies only to a matching game and revision', () => {
  cacheViewerCode('game-a', 'old', 1)
  assert.equal(currentViewerCode('game-a', 1), 'old')
  assert.equal(currentViewerCode('game-a', 2), undefined)
  assert.equal(currentViewerCode('game-b', 1), undefined)
  forgetViewerCode('game-a')
  assert.equal(currentViewerCode('game-a', 1), undefined)
})
