import { expect, test, type Page } from '@playwright/test'

const name = 'ערב חמישי'
const secret = '0042'
const code = 'חברים123'

async function createGame(page: Page, bitLink?: string, chips?: { buyIn: string; count: string }) {
  await page.goto('/')
  const health = await page.request.get('/api/v1/health')
  const { version } = await health.json()
  expect(version).toMatch(/^\d+\.\d+\.\d+$/)
  await expect(page.getByText(`גרסת האפליקציה ${version}`, { exact: true })).toBeVisible()
  await page.getByLabel('שם המשחק').fill(name)
  await page.getByLabel('קוד כניסה').fill(code)
  await page.getByLabel('סיסמת מנהל').fill(secret)
  if (chips) {
    await page.getByLabel('מחיר כניסה (₪)').fill(chips.buyIn)
    await page.getByLabel('ז׳יטונים לכל כניסה').fill(chips.count)
  }
  if (bitLink) {
    await page.getByText('קבוצת איסוף ב־bit (אופציונלי)').click()
    await page.getByLabel('קישור לקבוצת bit').fill(bitLink)
    await page.getByLabel('שם בעל קופת bit').fill('יעל')
  }
  await page.getByRole('button', { name: 'פתח משחק חדש' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
  return page.url()
}

test('admin records bit at entry and confirms an exit receipt before sharing settlement', async ({ page }) => {
  const bitLink = 'https://www.bitpay.co.il/app/share-info?i=fixture&j=true'
  await createGame(page, bitLink)
  await addPlayer(page, 'ברוך')
  await page.getByRole('button', { name: 'הוסף שחקן', exact: true }).click()
  const add = page.getByRole('dialog')
  await add.getByLabel('שם השחקן').fill('אור')
  await add.getByLabel('סכום רכישה (₪)').fill('25')
  await add.getByLabel('אמצעי תשלום').selectOption('BIT')
  await add.getByRole('button', { name: 'הוסף שחקן', exact: true }).click()
  await expect(add).toBeHidden()

  const debtor = page.getByRole('article', { name: 'ברוך' })
  const preview = page.getByRole('dialog', { name: 'הודעה פרטית' })
  await debtor.getByRole('button', { name: 'הכנת הודעה' }).click()
  await expect(preview.getByLabel('תצוגה מקדימה')).toHaveValue(new RegExp(bitLink.replace(/[.?]/g, '\\$&')))
  await preview.getByRole('button', { name: 'סגור' }).click()

  await debtor.getByRole('button', { name: 'יציאה', exact: true }).click()
  const exit = page.getByRole('dialog', { name: 'יציאה מהמשחק' })
  await exit.getByLabel('מספר ז׳יטונים ביציאה').fill('0')
  await expect(exit.getByText('יתרת חוב ביציאה:', { exact: false })).toContainText('50')
  await exit.getByRole('button', { name: 'אישור', exact: true }).click()
  const receipt = page.getByRole('dialog', { name: 'קבלת כסף בקבוצת bit' })
  await expect(receipt.getByRole('link', { name: 'פתח קבוצת bit' })).toHaveAttribute('href', bitLink)
  await receipt.getByLabel('סך הכסף שהתקבל ב־bit').fill('15.01')
  await expect(receipt.getByRole('button', { name: 'אשר קבלה ב־bit' })).toBeDisabled()
  await receipt.getByRole('checkbox').check()
  await receipt.getByRole('button', { name: 'אשר קבלה ב־bit' }).click()
  await expect(receipt).toBeHidden()

  await debtor.getByRole('button', { name: 'הכנת הודעה' }).click()
  await expect(preview.getByLabel('תצוגה מקדימה')).toHaveValue(/אפשר להעביר 34\.99 ₪ לקופת bit של יעל.*או לשלם ישירות לשחקנים/)
  await preview.getByRole('button', { name: 'סגור' }).click()
  await page.getByRole('link', { name: 'סיים משחק' }).click()
  await page.getByLabel('מספר ז׳יטונים עבור אור').fill('75')
  await page.getByRole('button', { name: 'אישור סיום משחק' }).click()
  await page.getByRole('dialog', { name: 'סיום המשחק' }).getByRole('button', { name: 'סיים משחק', exact: true }).click()
  await page.getByRole('listitem').filter({ hasText: 'אור' }).getByRole('button', { name: 'תצוגה והעתקת הודעה' }).click()
  await expect(preview.getByLabel('תצוגה מקדימה')).toHaveValue(/מגיעים לך 15\.01 ₪ מברוך.*לפנות ליעל/)
  await expect(preview.getByLabel('תצוגה מקדימה')).toHaveValue(/מברוך: 34\.99 ₪/)
})

async function addPlayer(page: Page, player: string, cash = false, phone?: string) {
  await page.getByRole('button', { name: 'הוסף שחקן' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('שם השחקן').fill(player)
  if (phone) await dialog.getByLabel('מספר טלפון (אופציונלי)').fill(phone)
  if (cash) await dialog.getByLabel('אמצעי תשלום').selectOption('CASH')
  await dialog.getByRole('button', { name: 'הוסף שחקן', exact: true }).click()
  await expect(dialog).toBeHidden()
}

test('mobile RTL game with three sessions, returning player and balanced settlement', async ({ page, browser }) => {
  const url = await createGame(page, undefined, { buyIn: '30', count: '200' })
  expect(url).toMatch(/\/game\/[\w-]{24}$/)
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.locator('html')).toHaveAttribute('lang', 'he')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  const viewerContext = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })
  const adminContext = await browser.newContext()
  try {
    const viewer = await viewerContext.newPage()
    await viewer.goto(url)
    await viewer.getByLabel('קוד כניסה').fill(code)
    await viewer.getByRole('button', { name: 'התחבר למשחק' }).click()
    await expect(viewer.getByRole('heading', { name })).toBeVisible()
    await expect(viewer.getByRole('button', { name: 'הוסף שחקן' })).toHaveCount(0)
    await expect(viewer.getByRole('link', { name: 'סיים משחק' })).toHaveCount(0)

    const admin = await adminContext.newPage()
    await admin.goto(url)
    await admin.getByRole('button', { name: 'מנהל', exact: true }).click()
    await admin.getByLabel('סיסמת מנהל').fill(secret)
    await admin.getByRole('button', { name: 'התחבר כמנהל' }).click()
    await expect(admin.getByText('מצב מנהל')).toBeVisible()
    await expect(viewer.getByText('חיבור בזמן אמת נותק')).toBeHidden()

    await page.getByRole('button', { name: 'שתף משחק' }).click()
    const invite = page.getByRole('dialog')
    const shared = await invite.getByLabel('תצוגה מקדימה').inputValue()
    expect(shared).toContain(url)
    expect(shared).toContain('קוד כניסה: ' + code)
    expect(shared).not.toContain(secret)
    await invite.getByRole('button', { name: 'סגור' }).click()

    await addPlayer(admin, 'דני', true)
    await expect(viewer.getByRole('article', { name: 'דני', exact: true })).toBeVisible({ timeout: 4500 })
    const player = page.getByRole('article', { name: 'דני', exact: true })
    await expect(player).toBeVisible()
    await viewer.getByRole('button', { name: 'סיכום ביניים' }).click()
    const liveSummary = viewer.getByRole('dialog', { name: 'סיכום ביניים' })
    const copySummary = liveSummary.getByRole('button', { name: 'העתק סיכום' })
    await copySummary.focus()

    await player.getByRole('button', { name: 'רכישה נוספת עבור דני' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'אישור', exact: true }).click()
    await expect(player.getByText('2 כניסות')).toBeVisible()
    await expect(liveSummary.getByLabel('סכומים לפי שחקן')).toHaveValue(/דני — רכישות: 60 ₪/)
    await expect(copySummary).toBeFocused()

    await player.getByRole('button', { name: 'יציאה', exact: true }).click()
    await page.getByLabel('מספר ז׳יטונים ביציאה').fill('10')
    await expect(page.getByText('שווי משוער')).toContainText('1.5')
    await page.getByRole('dialog').getByRole('button', { name: 'אישור', exact: true }).click()
    await expect(player.getByText(/יצא /)).toBeVisible()
    await addPlayer(page, 'דני')
    await expect(viewer.getByRole('article', { name: 'דני (2)' })).toBeVisible()

    await copySummary.click()
    await expect(liveSummary.getByRole('status')).toHaveText('הועתק')
    const copied = await viewer.evaluate(() => navigator.clipboard.readText())
    expect(copied).toContain('דני (יצא מהמשחק) — רכישות: 60 ₪')
    expect(copied).toContain('דני (2) — רכישות: 30 ₪')
    expect(copied).toContain('סך הרכישות במשחק: 90 ₪')
    await liveSummary.getByRole('button', { name: 'סגור' }).click()

    await page.reload()
    await expect(page.getByText('מצב מנהל')).toBeVisible()

    await page.getByRole('link', { name: 'סיים משחק' }).click()
    const chips = page.getByLabel('מספר ז׳יטונים עבור דני (2)')
    await chips.fill('400')
    await expect(page.getByRole('alert')).toContainText('קיים פער בקופה')
    await expect(page.getByRole('button', { name: 'אישור סיום משחק' })).toBeDisabled()
    await expect(page.getByText('הטיוטה שמורה')).toBeVisible()
    await page.reload()
    await expect(chips).toHaveValue('400')
    await chips.fill('590')
    await expect(page.getByRole('button', { name: 'אישור סיום משחק' })).toBeEnabled()
    await page.getByRole('button', { name: 'אישור סיום משחק' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'סיים משחק', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'סיכום משחק' })).toBeVisible()
    await expect(page.getByText('הקופה מאוזנת')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'העברות לביצוע' })).toBeVisible()

    await viewer.getByRole('link', { name: 'סיכום משחק' }).click()
    await viewer.getByRole('button', { name: 'העתק סיכום' }).click()
    await expect(viewer.getByText('הועתק', { exact: true })).toBeVisible()
    const summary = await viewer.evaluate(() => navigator.clipboard.readText())
    expect(summary).toContain('קופת המזומן')
    expect(summary).toContain('דני (2)')
    expect(summary).toContain('58.5 ₪')
    expect(summary).toContain('הקופה מאוזנת')
    await expect(viewer.getByRole('button', { name: 'אישור סיום משחק' })).toHaveCount(0)

    await page.getByRole('link', { name: 'חזרה למשחק' }).click()
    await page.getByRole('button', { name: 'מחק משחק' }).click()
    await expect(page.getByRole('dialog')).toContainText('יימחקו לצמיתות')
    await page.getByRole('dialog').getByRole('button', { name: 'מחק משחק' }).click()
    await expect(viewer.getByRole('heading', { name: 'המשחק אינו זמין' })).toBeVisible()
  } finally {
    await adminContext.close()
    await viewerContext.close()
  }
})

test('viewer falls back to polling when the WebSocket is unavailable', async ({ page, browser }) => {
  const url = await createGame(page)
  const context = await browser.newContext()
  try {
    await context.routeWebSocket('**/ws', ws => ws.close())
    const viewer = await context.newPage()
    await viewer.goto(url)
    await viewer.getByLabel('קוד כניסה').fill(code)
    await viewer.getByRole('button', { name: 'התחבר למשחק' }).click()
    await expect(viewer.getByText('חיבור בזמן אמת נותק')).toBeVisible()
    await addPlayer(page, 'אור')
    await expect(viewer.getByRole('article', { name: 'אור' })).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: 'מחק משחק' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'מחק משחק' }).click()
    await expect(page.getByRole('heading', { name: 'המשחק אינו זמין' })).toBeVisible()
  } finally {
    await context.close()
  }
})

test('a seated administrator hands off control before their exit is recorded', async ({ page, browser }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    window.open = () => ({
      location: { replace(url: string) { sessionStorage.setItem('mockHandoffChat', url) } },
    } as unknown as Window)
  })
  await page.goto('/')
  await page.getByLabel('שם המשחק').fill(name)
  await page.getByLabel('קוד כניסה').fill(code)
  await page.getByLabel('סיסמת מנהל').fill(secret)
  await page.getByRole('checkbox', { name: 'אני משתתף גם כשחקן' }).check()
  await page.getByLabel('השם שלי במשחק').fill('נועה')
  await page.getByLabel('אמצעי תשלום').selectOption('CASH')
  await page.getByRole('button', { name: 'פתח משחק חדש' }).click()

  const manager = page.getByRole('article', { name: 'נועה', exact: true })
  await expect(manager.getByText('מנהל המשחק')).toBeVisible()
  await manager.getByRole('button', { name: 'יציאה', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'העברת ניהול ויציאה' })
  await expect(dialog.getByText('כדי להעביר את הניהול, צריך לפחות עוד שחקן פעיל אחד.')).toBeVisible()
  await dialog.getByRole('button', { name: 'סגור' }).click()

  await addPlayer(page, 'מאיה', false, '050-1234567')
  await manager.getByRole('button', { name: 'יציאה', exact: true }).click()
  await dialog.getByLabel('מי יקבל את הניהול?').selectOption({ label: 'מאיה' })
  await dialog.getByLabel('מספר הז׳יטונים של המנהל').fill('25')
  await dialog.getByRole('button', { name: 'יצירת קישור להעברה' }).click()
  expect(await page.evaluate(() => sessionStorage.getItem('mockHandoffChat'))).toBeNull()
  await dialog.getByRole('button', { name: 'העתק הודעה ופתח בוואטסאפ' }).click()
  await expect(dialog.getByRole('status')).toContainText('הדביקו')
  expect(await page.evaluate(() => sessionStorage.getItem('mockHandoffChat'))).toBe('https://wa.me/972501234567')
  const message = await page.evaluate(() => navigator.clipboard.readText())
  const transferLink = message.match(/https?:\/\/[^\s]+#handoff=[a-f0-9-]{36}/)?.[0]
  expect(transferLink).toBeTruthy()
  expect(new URL(transferLink!).pathname).toBe(new URL(page.url()).pathname)
  await dialog.getByRole('button', { name: 'סגור' }).click()
  await expect(manager.getByText('מנהל המשחק')).toBeVisible()
  await expect(manager.getByText(/יצא /)).toHaveCount(0)

  const context = await browser.newContext()
  try {
    const successor = await context.newPage()
    await successor.goto(page.url())
    await successor.getByLabel('קוד כניסה').fill(code)
    await successor.getByRole('button', { name: 'התחבר למשחק' }).click()
    await expect(successor.getByRole('heading', { name })).toBeVisible()
    await successor.goto(transferLink!)
    await expect(successor.getByRole('heading', { name: 'קבלת ניהול' })).toBeVisible()
    await expect(successor).toHaveURL(page.url())
    await expect(successor.getByLabel('קוד העברת ניהול')).toHaveCount(0)
    await successor.getByLabel('סיסמת מנהל חדשה').fill('0937')
    await successor.getByRole('button', { name: 'אישור קבלת ניהול' }).click()
    await expect(successor.getByText('מצב מנהל')).toBeVisible()
    await expect(successor.getByRole('article', { name: 'מאיה', exact: true }).getByText('מנהל המשחק')).toBeVisible()
    await expect(manager.getByText(/יצא /)).toBeVisible()
    await expect(page.getByText('מצב מנהל')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'הוסף שחקן' })).toHaveCount(0)

    await successor.evaluate(() => localStorage.removeItem('session:' + location.pathname.split('/').at(-1)))
    await successor.reload()
    await successor.getByRole('button', { name: 'מנהל', exact: true }).click()
    await successor.getByLabel('סיסמת מנהל', { exact: true }).fill('0937')
    await successor.getByRole('button', { name: 'התחבר כמנהל' }).click()
    await expect(successor.getByText('מצב מנהל')).toBeVisible()

    await successor.getByRole('button', { name: 'מחק משחק' }).click()
    await successor.getByRole('dialog').getByRole('button', { name: 'מחק משחק' }).click()
    await expect(page.getByRole('heading', { name: 'המשחק אינו זמין' })).toBeVisible()
  } finally {
    await context.close()
  }
})

test('private invitation, VCF confirmation, and final settlement sharing', async ({ page, browser }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    sessionStorage.removeItem('mockWhatsApp')
    Object.defineProperty(navigator, 'contacts', { value: undefined, configurable: true })
    window.open = () => ({
      location: { replace(url: string) { sessionStorage.setItem('mockWhatsApp', url) } },
    } as unknown as Window)
  })
  const url = await createGame(page)
  expect(await page.evaluate(() => Object.keys(sessionStorage).some(key => key.startsWith('code:')))).toBe(false)

  await page.getByRole('button', { name: 'הוסף שחקן', exact: true }).click()
  const add = page.getByRole('dialog', { name: 'הוסף שחקן' })
  await add.getByLabel('שם השחקן').fill('נועה')
  await add.getByLabel('מספר טלפון (אופציונלי)').fill('bad')
  await add.getByLabel('אמצעי תשלום').selectOption('CASH')
  await add.getByRole('button', { name: 'הוסף שחקן ושלח הזמנה' }).click()
  await expect(add.getByRole('alert')).toContainText('מספר טלפון')
  expect(await page.evaluate(() => sessionStorage.getItem('mockWhatsApp'))).toBeNull()
  await add.getByLabel('מספר טלפון (אופציונלי)').fill('050-1234567')
  await add.getByRole('button', { name: 'הוסף שחקן ושלח הזמנה' }).click()
  const dialog = page.getByRole('dialog', { name: 'הודעה פרטית' })
  const invite = dialog.getByLabel('תצוגה מקדימה')
  await expect(invite).toHaveValue(/היי נועה/)
  const original = await invite.inputValue()
  expect(original).toContain(code)
  expect(original).toContain(url)
  expect(original).not.toContain(secret)
  await invite.fill(original + '\nנתראה!')
  const recorded = page.waitForResponse(response => response.url().endsWith('/communication-events') && response.ok())
  await dialog.getByRole('button', { name: 'פתח בוואטסאפ' }).click()
  await recorded
  const opened = await page.evaluate(() => sessionStorage.getItem('mockWhatsApp'))
  expect(new URL(opened!).pathname).toBe('/972501234567')
  expect(new URL(opened!).searchParams.get('text')).toContain('נתראה!')
  await expect(dialog.getByText('וואטסאפ נפתח', { exact: true }).first()).toBeVisible()
  await expect(dialog.getByText('סומן כנשלח', { exact: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'סגור' }).click()

  await page.getByRole('button', { name: 'ייבוא אנשי קשר', exact: true }).click()
  const importer = page.getByRole('dialog', { name: 'ייבוא אנשי קשר' })
  await expect(importer.getByRole('button', { name: 'בחירה מאנשי הקשר' })).toHaveCount(0)
  await importer.getByLabel('ייבוא קובץ VCF').setInputFiles({
    name: 'contacts.vcf', mimeType: 'text/vcard',
    buffer: Buffer.from('BEGIN:VCARD\nVERSION:3.0\nFN:אור\nEND:VCARD\n'),
  })
  await importer.getByRole('checkbox', { name: 'אור' }).check()
  await importer.getByRole('button', { name: 'המשך לאישור שחקנים' }).click()
  await expect(add.getByLabel('שם השחקן')).toHaveValue('אור')
  await expect(page.getByRole('article', { name: 'אור', exact: true })).toHaveCount(0)
  await add.getByRole('button', { name: 'הוסף שחקן', exact: true }).click()
  await expect(page.getByRole('article', { name: 'אור', exact: true })).toBeVisible()

  await page.reload()
  await page.getByRole('button', { name: 'שתף משחק', exact: true }).click()
  const group = page.getByRole('dialog', { name: 'שתף בקבוצת וואטסאפ' })
  await expect(group.getByLabel('תצוגה מקדימה')).toHaveCount(0)
  await group.getByLabel('קוד הכניסה למשחק').fill(code)
  await group.getByRole('button', { name: 'אמת קוד כניסה' }).click()
  await expect(group.getByLabel('תצוגה מקדימה')).toHaveValue(/קוד כניסה: חברים123/)
  await group.getByRole('button', { name: 'סגור' }).click()
  expect(await page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('code:')))).toBe(false)

  const viewerContext = await browser.newContext()
  try {
    const viewer = await viewerContext.newPage()
    await viewer.goto(url)
    await viewer.getByLabel('קוד כניסה').fill(code)
    await viewer.getByRole('button', { name: 'התחבר למשחק' }).click()
    await expect(viewer.getByRole('article', { name: 'נועה', exact: true })).toBeVisible()
    await expect(viewer.getByRole('button', { name: 'שלח הודעה בוואטסאפ' })).toHaveCount(0)
    await expect(viewer.getByText('+972501234567')).toHaveCount(0)

    await page.getByRole('article', { name: 'נועה', exact: true }).getByRole('button', { name: 'יציאה', exact: true }).click()
    const exit = page.getByRole('dialog', { name: 'יציאה מהמשחק' })
    await exit.getByLabel('מספר ז׳יטונים ביציאה').fill('100')
    await exit.getByRole('button', { name: 'אישור', exact: true }).click()
    await expect(exit).toBeHidden()
    await page.getByRole('link', { name: 'סיים משחק' }).click()
    await page.getByLabel('מספר ז׳יטונים עבור אור').fill('0')
    await page.getByRole('button', { name: 'אישור סיום משחק' }).click()
    await page.getByRole('dialog', { name: 'סיום המשחק' }).getByRole('button', { name: 'סיים משחק', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'שליחת התחשבנות לשחקנים' })).toBeVisible()

    await page.getByRole('button', { name: 'הכנת הודעה אישית' }).click()
    await expect(dialog.getByLabel('תצוגה מקדימה')).toHaveValue(/יתרה סופית: 100 ₪ לקבלה/)
    const finalText = await dialog.getByLabel('תצוגה מקדימה').inputValue()
    expect(finalText).toContain('שולם במזומן: 50 ₪')
    expect(finalText).toContain('מקופת המזומן: 50 ₪')
    expect(finalText).toContain('מאור: 50 ₪')
    await dialog.getByRole('button', { name: 'סגור' }).click()

    await page.getByRole('button', { name: 'תצוגה והעתקת הודעה' }).click()
    await expect(dialog.getByRole('button', { name: 'פתח בוואטסאפ' })).toHaveCount(0)
    await expect(dialog.getByLabel('תצוגה מקדימה')).toHaveValue(/יתרה סופית: 50 ₪ לתשלום/)
    await dialog.getByRole('button', { name: 'העתק הודעה' }).click()
    await expect(dialog.getByRole('status')).toHaveText('הודעה הועתקה')
    await expect(viewer.getByRole('link', { name: 'סיכום משחק' })).toBeVisible()
    await viewer.getByRole('link', { name: 'סיכום משחק' }).click()
    await expect(viewer.getByRole('heading', { name: 'שליחת התחשבנות לשחקנים' })).toHaveCount(0)
    await dialog.getByRole('button', { name: 'סגור' }).click()
    await page.getByRole('link', { name: 'חזרה למשחק' }).click()
    await page.getByRole('button', { name: 'מחק משחק' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'מחק משחק' }).click()
    await expect(viewer.getByRole('heading', { name: 'המשחק אינו זמין' })).toBeVisible()
  } finally {
    await viewerContext.close()
  }
})

test('native picker previews selected contacts before any purchases', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'contacts', { configurable: true, value: {
      select: async (fields: string[]) => {
        if (fields.join('/') !== 'name/tel') throw new Error('Unexpected fields')
        return [{ name: ['מאיה'], tel: ['050-1234567', '+12025550103'] }]
      },
    } })
  })
  await createGame(page)
  await page.getByRole('button', { name: 'ייבוא אנשי קשר', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'ייבוא אנשי קשר' })
  await dialog.getByRole('button', { name: 'בחירה מאנשי הקשר' }).click()
  await dialog.getByRole('checkbox', { name: 'מאיה' }).check()
  await dialog.getByLabel('מספרים שנמצאו').selectOption('+12025550103')
  await dialog.getByRole('button', { name: 'המשך לאישור שחקנים' }).click()
  const add = page.getByRole('dialog', { name: 'הוסף שחקן' })
  await expect(add.getByLabel('מספר טלפון (אופציונלי)')).toHaveValue('+12025550103')
  await add.getByRole('button', { name: 'ביטול' }).click()
  await expect(page.getByRole('article', { name: 'מאיה', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'מחק משחק' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'מחק משחק' }).click()
  await expect(page.getByRole('heading', { name: 'המשחק אינו זמין' })).toBeVisible()
})

test('group sharing uses the verified code and supports an explicit reset', async ({ page, browser }) => {
  await page.addInitScript(() => {
    window.open = () => ({
      location: { replace(url: string) { sessionStorage.setItem('mockGroupShare', url) } },
    } as unknown as Window)
  })
  const url = await createGame(page)
  const context = await browser.newContext()
  try {
    const viewer = await context.newPage()
    await viewer.goto(url)
    await viewer.getByLabel('קוד כניסה').fill(code)
    await viewer.getByRole('button', { name: 'התחבר למשחק' }).click()
    await expect(viewer.getByRole('heading', { name, exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'שתף בקבוצת וואטסאפ', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'שתף בקבוצת וואטסאפ' })
    await expect(dialog.getByLabel('תצוגה מקדימה')).toHaveValue(/מצב המשחק: פעיל/)
    await dialog.locator('summary').filter({ hasText: 'קישור הזמנה לקבוצת הוואטסאפ' }).click()
    const link = 'https://chat.whatsapp.com/abcdefghijklmnop'
    await dialog.getByRole('textbox', { name: 'קישור הזמנה לקבוצת הוואטסאפ' }).fill(link)
    await dialog.getByRole('button', { name: 'שמור קישור לקבוצה' }).click()
    await expect(dialog.getByRole('link', { name: 'פתח קישור לקבוצה' })).toHaveAttribute('href', link)

    await dialog.getByLabel('סוג הודעה').selectOption('invitation')
    await expect(dialog.getByLabel('תצוגה מקדימה')).toHaveValue(/chat\.whatsapp\.com/)
    await dialog.getByRole('button', { name: 'קביעת קוד כניסה חדש' }).click()
    await dialog.getByLabel('קוד כניסה חדש').fill('צופים5678')
    await dialog.getByRole('checkbox', { name: 'אני מאשר לנתק צופים ולבטל את הקוד הקודם' }).check()
    await dialog.getByRole('button', { name: 'אפס קוד כניסה' }).click()
    await expect(dialog.getByLabel('תצוגה מקדימה')).toHaveValue(/קוד כניסה: צופים5678/)
    await expect(viewer.getByRole('heading', { name: 'התחבר למשחק' })).toBeVisible()
    expect(await page.evaluate(() => sessionStorage.getItem('mockGroupShare'))).toBeNull()
    await dialog.getByRole('button', { name: 'פתח בוואטסאפ' }).click()
    const destination = new URL((await page.evaluate(() => sessionStorage.getItem('mockGroupShare')))!)
    expect(destination.pathname).toBe('/')
    expect(destination.searchParams.get('text')).toContain(link)
    expect(destination.searchParams.get('text')).toContain('צופים5678')
    expect(destination.searchParams.get('text')).not.toContain(code)
    await dialog.getByRole('button', { name: 'סגור' }).click()
    await page.getByRole('button', { name: 'מחק משחק' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'מחק משחק' }).click()
    await expect(page.getByRole('heading', { name: 'המשחק אינו זמין' })).toBeVisible()
  } finally {
    await context.close()
  }
})
