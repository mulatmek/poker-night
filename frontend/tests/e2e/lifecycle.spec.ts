import { expect, test, type Page } from '@playwright/test'

const name = 'ערב חמישי'
const secret = '0042'
const code = 'חברים123'

async function createGame(page: Page) {
  await page.goto('/')
  await page.getByLabel('שם המשחק').fill(name)
  await page.getByLabel('קוד כניסה').fill(code)
  await page.getByLabel('סיסמת מנהל').fill(secret)
  await page.getByRole('button', { name: 'פתח משחק חדש' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
  return page.url()
}

async function addPlayer(page: Page, player: string, cash = false) {
  await page.getByRole('button', { name: 'הוסף שחקן' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('שם השחקן').fill(player)
  if (cash) await dialog.getByLabel('אמצעי תשלום').selectOption('CASH')
  await dialog.getByRole('button', { name: 'אישור', exact: true }).click()
  await expect(dialog).toBeHidden()
}

test('mobile RTL game with three sessions, returning player and balanced settlement', async ({ page, browser }) => {
  const url = await createGame(page)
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
    const shareLink = await invite.getByRole('link', { name: 'שתף בוואטסאפ' }).getAttribute('href')
    const shared = new URL(shareLink!).searchParams.get('text')
    expect(shared).toBe(`♠️ ${name}\n${url}\nקוד כניסה: ${code}`)
    await invite.getByRole('button', { name: 'סגור' }).click()

    await addPlayer(admin, 'דני', true)
    await expect(viewer.getByRole('article', { name: 'דני', exact: true })).toBeVisible({ timeout: 4500 })
    const player = page.getByRole('article', { name: 'דני', exact: true })
    await expect(player).toBeVisible()
    await player.getByRole('button', { name: 'רכישה נוספת עבור דני' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'אישור', exact: true }).click()
    await expect(player.getByText('2 כניסות')).toBeVisible()

    await player.getByRole('button', { name: 'יציאה', exact: true }).click()
    await page.getByLabel('שווי הצ׳יפים בשקלים').fill('0')
    await page.getByRole('dialog').getByRole('button', { name: 'אישור', exact: true }).click()
    await expect(player.getByText(/יצא /)).toBeVisible()
    await addPlayer(page, 'דני')
    await expect(viewer.getByRole('article', { name: 'דני (2)' })).toBeVisible()
    await page.reload()
    await expect(page.getByText('מצב מנהל')).toBeVisible()

    await page.getByRole('link', { name: 'סיים משחק' }).click()
    const chips = page.getByLabel('שווי צ׳יפים עבור דני (2)')
    await chips.fill('100')
    await expect(page.getByRole('alert')).toContainText('קיים פער בקופה')
    await expect(page.getByRole('button', { name: 'אישור סיום משחק' })).toBeDisabled()
    await expect(page.getByText('הטיוטה שמורה')).toBeVisible()
    await page.reload()
    await expect(chips).toHaveValue('100')
    await chips.fill('150')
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

  await addPlayer(page, 'מאיה')
  await manager.getByRole('button', { name: 'יציאה', exact: true }).click()
  await dialog.getByLabel('מי יקבל את הניהול?').selectOption({ label: 'מאיה' })
  await dialog.getByLabel('שווי הצ׳יפים של המנהל בשקלים').fill('25')
  await dialog.getByRole('button', { name: 'יצירת קוד העברה' }).click()
  const invitation = dialog.getByLabel('קוד חד־פעמי להעברה')
  await expect(invitation).toHaveValue(/^[a-f0-9-]{36}$/)
  const handoffCode = await invitation.inputValue()
  await dialog.getByRole('button', { name: 'סגור' }).click()
  await expect(manager.getByText('מנהל המשחק')).toBeVisible()
  await expect(manager.getByText(/יצא /)).toHaveCount(0)

  const context = await browser.newContext()
  try {
    const successor = await context.newPage()
    await successor.goto(page.url())
    await successor.getByRole('button', { name: 'קבלת ניהול', exact: true }).click()
    await successor.getByLabel('קוד העברת ניהול').fill(handoffCode)
    await successor.getByLabel('סיסמת מנהל חדשה').fill('0937')
    await successor.getByRole('button', { name: 'אישור קבלת ניהול' }).click()
    await expect(successor.getByText('מצב מנהל')).toBeVisible()
    await expect(successor.getByRole('article', { name: 'מאיה', exact: true }).getByText('מנהל המשחק')).toBeVisible()
    await expect(manager.getByText(/יצא /)).toBeVisible()
    await expect(page.getByText('מצב מנהל')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'הוסף שחקן' })).toHaveCount(0)

    await successor.getByRole('button', { name: 'מחק משחק' }).click()
    await successor.getByRole('dialog').getByRole('button', { name: 'מחק משחק' }).click()
    await expect(page.getByRole('heading', { name: 'המשחק אינו זמין' })).toBeVisible()
  } finally {
    await context.close()
  }
})
