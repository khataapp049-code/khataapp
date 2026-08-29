import type { Lang } from '../i18n/strings'

const inGrouping = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

/** ₹1,25,50,000 — Indian grouping, no paise. Sign is rendered by the caller. */
export function money(n: number): string {
  return '₹' + inGrouping.format(Math.abs(Math.round(n)))
}

export function signedMoney(n: number): string {
  const r = Math.round(n)
  return (r < 0 ? '-' : '') + money(r)
}

const MONTHS: Record<Lang, string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hi: ['जन', 'फ़र', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुला', 'अग', 'सित', 'अक्तू', 'नव', 'दिस'],
}

/** "27 Aug" / "27 Aug 2025" if it is not the current year. */
export function shortDate(iso: string, lang: Lang): string {
  const [y, m, d] = iso.split('-').map(Number)
  const label = `${d} ${MONTHS[lang][(m ?? 1) - 1]}`
  return y === new Date().getFullYear() ? label : `${label} ${y}`
}

export function todayISO(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Digits only, so "98 765-43210" and "+91 98765 43210" match the same customer. */
export function digits(s: string): string {
  return s.replace(/\D/g, '')
}
