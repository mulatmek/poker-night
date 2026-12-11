import { money } from './format.ts'

export function whatsappUrl(text: string, phone?: string | null): string {
  if (phone && !/^\+[1-9]\d{6,14}$/.test(phone)) throw new Error('Invalid E.164 phone number')
  return 'https://wa.me/' + (phone ? phone.slice(1) : '') + (text ? '?text=' + encodeURIComponent(text) : '')
}

export function invitationMessage(game: {
  name: string; buyIn: number; url: string; code: string; group?: string | null
}, name?: string) {
  return [
    name ? `♠️ היי ${name}, ברוך הבא לערב הפוקר!` : '♠️ הזמנה לערב הפוקר',
    '🎲 משחק: ' + game.name,
    '💰 מחיר כניסה: ' + money(game.buyIn),
    '🔑 קוד כניסה: ' + game.code,
    '🔗 לצפייה במשחק בזמן אמת:',
    game.url,
    'פתחו את הקישור והזינו את קוד הכניסה כדי לראות את הרכישות, הקופה וההתחשבנות.',
    ...(game.group ? ['קישור לקבוצת הוואטסאפ: ' + game.group] : []),
  ].join('\n')
}

export function openWhatsApp(url: string, launch = () => window.open('about:blank', '_blank')) {
  const tab = launch()
  if (!tab) return false
  try {
    tab.opener = null
    tab.location.replace(url)
    return true
  } catch {
    tab.close()
    return false
  }
}

export async function nativeShare(text: string, share?: (data: ShareData) => Promise<void>) {
  if (!share) return 'fallback'
  try {
    await share({ text })
    return 'shared'
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
    return 'fallback'
  }
}
