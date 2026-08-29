import type { PayMode } from './db.ts'
import type { TransactionQuery } from './query.ts'
import { fuzzyKey, looseMatch, normalizeDigits } from './devanagari.ts'

/**
 * Turns one spoken sentence into either a search or a proposed transaction.
 *
 * Pure functions only — no recognition, no database, no side effects. Everything here is
 * covered by `npm test`, because a parser that guesses wrong about money is worse than no
 * parser at all. Nothing it returns is ever committed without the user confirming it.
 *
 * Hindi, Hinglish and English all reduce to the same `fuzzyKey`, so "पंद्रह", "pandrah" and
 * "pandarah" are one word as far as this file is concerned.
 */

export interface VoiceCustomer {
  id: string
  name: string
}

export interface VoiceAccount {
  id: string
  name: string
  type: 'cash' | 'bank' | 'upi' | 'other'
}

export interface VoiceContext {
  customers: VoiceCustomer[]
  accounts: VoiceAccount[]
  /** YYYY-MM-DD — passed in so the parser stays deterministic and testable. */
  today: string
}

export type VoiceIntent =
  | {
      kind: 'open_customer'
      transcript: string
      customerId: string
      customerName: string
    }
  | {
      kind: 'search'
      transcript: string
      query: TransactionQuery
      customerName?: string
      accountName?: string
    }
  | {
      kind: 'add_payment'
      transcript: string
      customerId: string
      customerName: string
      amount: number
      mode: PayMode
      accountId?: string
      accountName?: string
      date: string
    }
  | {
      kind: 'add_purchase'
      transcript: string
      customerId: string
      customerName: string
      amount: number
      description?: string
      date: string
    }
  | {
      kind: 'unknown'
      transcript: string
      reason: 'no_customer' | 'no_amount' | 'not_understood'
    }

// ---------------------------------------------------------------- vocabulary

const key = (s: string) => fuzzyKey(s)

const buildSet = (words: string[]) => new Set(words.map(key))

/** 1–99 in the spellings a shopkeeper actually says. Devanagari maps onto the same keys. */
const NUMBER_WORDS: Record<string, number> = {}
const addNumber = (value: number, ...spellings: string[]) => {
  for (const s of spellings) NUMBER_WORDS[key(s)] = value
}
addNumber(1, 'ek', 'एक')
addNumber(2, 'do', 'दो')
addNumber(3, 'teen', 'तीन')
addNumber(4, 'char', 'chaar', 'चार')
addNumber(5, 'panch', 'paanch', 'पांच', 'पाँच')
addNumber(6, 'chhe', 'che', 'chah', 'छह', 'छे')
addNumber(7, 'saat', 'सात')
addNumber(8, 'aath', 'आठ')
addNumber(9, 'nau', 'नौ')
addNumber(10, 'das', 'दस')
addNumber(11, 'gyarah', 'ग्यारह')
addNumber(12, 'barah', 'बारह')
addNumber(13, 'terah', 'तेरह')
addNumber(14, 'chaudah', 'चौदह')
addNumber(15, 'pandrah', 'pandarah', 'पंद्रह')
addNumber(16, 'solah', 'सोलह')
addNumber(17, 'satrah', 'सत्रह')
addNumber(18, 'atharah', 'अठारह')
addNumber(19, 'unnis', 'unnees', 'उन्नीस')
addNumber(20, 'bees', 'बीस')
addNumber(25, 'pachees', 'pachchis', 'पच्चीस')
addNumber(30, 'tees', 'तीस')
addNumber(40, 'chalees', 'चालीस')
addNumber(50, 'pachas', 'pachaas', 'पचास')
addNumber(60, 'saath', 'साठ')
addNumber(70, 'sattar', 'सत्तर')
addNumber(75, 'pachhattar', 'पचहत्तर')
addNumber(80, 'assi', 'अस्सी')
addNumber(90, 'nabbe', 'नब्बे')
addNumber(1.5, 'dedh', 'डेढ़')
addNumber(2.5, 'dhai', 'ढाई')

const MULTIPLIERS: Record<string, number> = {}
const addMultiplier = (value: number, ...spellings: string[]) => {
  for (const s of spellings) MULTIPLIERS[key(s)] = value
}
addMultiplier(100, 'sau', 'सौ', 'hundred')
addMultiplier(1000, 'hazaar', 'hazar', 'hajar', 'hajaar', 'हजार', 'हज़ार', 'thousand')
addMultiplier(100000, 'lakh', 'lac', 'लाख')
addMultiplier(10000000, 'crore', 'karod', 'करोड़')

/** "sadhe teen" = 3.5, "sava do" = 2.25, "paune char" = 3.75 */
const FRACTION_PREFIX: Record<string, number> = {
  [key('sadhe')]: 0.5,
  [key('साढ़े')]: 0.5,
  [key('sava')]: 0.25,
  [key('सवा')]: 0.25,
  [key('paune')]: -0.25,
  [key('पौने')]: -0.25,
}

// Payment and purchase verbs are matched exactly, never fuzzily: "diya" (gave) and "liya"
// (took) are one letter apart and mean opposite things.
const PAYMENT_WORDS = buildSet([
  'diye', 'diya', 'die', 'diyaa', 'dia', 'diyehain', 'jama', 'jamaa', 'bhugtan', 'payment',
  'pay', 'paid', 'transfer', 'bheje', 'bheja', 'chukaye', 'chukaya', 'chukta', 'दिए', 'दिया',
  'जमा', 'भुगतान', 'भेजे', 'भेजा', 'चुकाए', 'ट्रांसफर',
])
const PURCHASE_WORDS = buildSet([
  'liya', 'liye', 'lia', 'liyaa', 'kharida', 'kharidi', 'kharide', 'kharid', 'kharidta',
  'purchase', 'bought', 'uthaya', 'uthaye', 'lelia', 'लिया', 'लिए', 'खरीदा', 'खरीदी', 'ख़रीदा',
])
const SEARCH_WORDS = buildSet([
  'dikhao', 'dikha', 'dikhaiye', 'dikhana', 'batao', 'bata', 'bataiye', 'show', 'search',
  'dekhna', 'dekhao', 'nikalo', 'list', 'दिखाओ', 'दिखा', 'बताओ', 'बता', 'निकालो',
])
const OPEN_WORDS = buildSet(['kholo', 'khol', 'kholiye', 'open', 'खोलो', 'खोल'])
const KHATA_WORDS = buildSet(['khata', 'khaata', 'account', 'खाता'])
const TRANSACTION_WORDS = buildSet([
  'transaction', 'transactions', 'lenden', 'lendein', 'entry', 'entries', 'लेनदेन', 'लेन',
])
const QUESTION_WORDS = buildSet(['kya', 'kitna', 'kitne', 'क्या', 'कितना', 'कितने'])

const MODE_WORDS: Array<{ mode: PayMode; keys: Set<string> }> = [
  { mode: 'cash', keys: buildSet(['cash', 'nakad', 'nagad', 'naqad', 'नकद', 'नक़द']) },
  { mode: 'upi', keys: buildSet(['upi', 'यूपीआई']) },
  { mode: 'bank', keys: buildSet(['bank', 'neft', 'imps', 'rtgs', 'बैंक']) },
]

/** Spoken forms that recognisers commonly return for the default accounts. */
const ACCOUNT_ALIASES: Record<string, string[]> = {
  phonepe: ['phone pay', 'phone pe', 'fonepe', 'फोनपे', 'फ़ोनपे'],
  'google pay': ['gpay', 'g pay', 'googlepay', 'गूगल पे'],
  sbi: ['state bank', 'एसबीआई'],
  hdfc: ['एचडीएफसी'],
  paytm: ['पेटीएम'],
}

const MONTHS: Record<string, number> = {}
const addMonth = (index: number, ...spellings: string[]) => {
  for (const s of spellings) MONTHS[key(s)] = index
}
addMonth(0, 'january', 'jan', 'janvari', 'जनवरी')
addMonth(1, 'february', 'feb', 'farvari', 'फरवरी')
addMonth(2, 'march', 'mar', 'मार्च')
addMonth(3, 'april', 'apr', 'अप्रैल')
addMonth(4, 'may', 'mai', 'मई')
addMonth(5, 'june', 'jun', 'जून')
addMonth(6, 'july', 'jul', 'जुलाई')
addMonth(7, 'august', 'aug', 'agast', 'अगस्त')
addMonth(8, 'september', 'sep', 'sept', 'sitambar', 'सितंबर')
addMonth(9, 'october', 'oct', 'aktubar', 'अक्तूबर', 'अक्टूबर')
addMonth(10, 'november', 'nov', 'navambar', 'नवंबर')
addMonth(11, 'december', 'dec', 'disambar', 'दिसंबर')

const STOPWORDS = buildSet([
  'ne', 'ka', 'ki', 'ke', 'ko', 'se', 'me', 'mein', 'par', 'aur', 'hai', 'hain', 'tha', 'the',
  'rupaye', 'rupees', 'rupee', 'rs', 'rupya', 'rupaiya', 'ka', 'saare', 'sare', 'sab', 'sabhi',
  'wala', 'wale', 'total', 'ne', 'is', 'us', 'aaya', 'aaye', 'mila', 'mile', 'please',
  'ने', 'का', 'की', 'के', 'को', 'से', 'में', 'और', 'है', 'हैं', 'सारे', 'सब', 'रुपये', 'रुपए',
])

// ---------------------------------------------------------------- helpers

interface Token {
  raw: string
  key: string
  index: number
}

function tokenize(transcript: string): Token[] {
  const cleaned = normalizeDigits(transcript)
    .replace(/[,₹]/g, '')
    // \p{M} keeps Devanagari matras attached — without it "दो" collapses to "द".
    .replace(/[^\p{L}\p{N}\p{M}\s./-]/gu, ' ')
    .trim()
  return cleaned
    .split(/\s+/)
    .filter(Boolean)
    .map((raw, index) => ({ raw: raw.toLowerCase(), key: key(raw), index }))
}

const isDigits = (s: string) => /^\d+$/.test(s)

function iso(y: number, m: number, d: number): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${y}-${p(m + 1)}-${p(d)}`
}

function shiftDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return iso(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate())
}

// ---------------------------------------------------------------- amount

interface AmountResult {
  amount: number | null
  consumed: Set<number>
}

export function parseAmount(tokens: Token[]): AmountResult {
  const consumed = new Set<number>()
  let total = 0
  let current: number | null = null
  let fraction = 0
  let sawAny = false

  for (const t of tokens) {
    if (isDigits(t.raw)) {
      if (current !== null) total += current
      current = Number(t.raw) + fraction
      fraction = 0
      consumed.add(t.index)
      sawAny = true
      continue
    }
    if (FRACTION_PREFIX[t.key] !== undefined) {
      fraction = FRACTION_PREFIX[t.key]
      consumed.add(t.index)
      continue
    }
    if (NUMBER_WORDS[t.key] !== undefined) {
      if (current !== null) total += current
      current = NUMBER_WORDS[t.key] + fraction
      fraction = 0
      consumed.add(t.index)
      sawAny = true
      continue
    }
    if (MULTIPLIERS[t.key] !== undefined) {
      total += (current ?? 1) * MULTIPLIERS[t.key]
      current = null
      consumed.add(t.index)
      sawAny = true
      continue
    }
  }
  if (current !== null) total += current
  if (!sawAny || total <= 0) return { amount: null, consumed: new Set() }
  return { amount: Math.round(total), consumed }
}

// ---------------------------------------------------------------- date

interface DateResult {
  from?: string
  to?: string
  consumed: Set<number>
}

export function parseDateRange(tokens: Token[], today: string): DateResult {
  const consumed = new Set<number>()
  const [ty, tm] = today.split('-').map(Number)

  for (const t of tokens) {
    if (t.key === key('aaj') || t.key === key('आज')) {
      consumed.add(t.index)
      return { from: today, to: today, consumed }
    }
    // "kal" is both yesterday and tomorrow; future entries are not allowed, so it is yesterday.
    if (t.key === key('kal') || t.key === key('कल')) {
      consumed.add(t.index)
      const d = shiftDays(today, -1)
      return { from: d, to: d, consumed }
    }
    if (t.key === key('parso') || t.key === key('परसों')) {
      consumed.add(t.index)
      const d = shiftDays(today, -2)
      return { from: d, to: d, consumed }
    }
    if (t.key === key('hafte') || t.key === key('hafta') || t.key === key('हफ्ते') || t.key === key('week')) {
      consumed.add(t.index)
      return { from: shiftDays(today, -6), to: today, consumed }
    }
    if (t.key === key('mahine') || t.key === key('mahina') || t.key === key('महीने') || t.key === key('month')) {
      consumed.add(t.index)
      return { from: iso(ty, tm - 1, 1), to: today, consumed }
    }
  }

  // "28 august", "august 28", "28 अगस्त 2026"
  for (let i = 0; i < tokens.length; i++) {
    const monthIndex = MONTHS[tokens[i].key]
    if (monthIndex === undefined) continue
    const neighbours = [tokens[i - 1], tokens[i + 1]].filter(Boolean)
    let day: number | null = null
    let dayToken: Token | undefined
    for (const n of neighbours) {
      const value = isDigits(n.raw) ? Number(n.raw) : NUMBER_WORDS[n.key]
      if (value !== undefined && value !== null && value >= 1 && value <= 31) {
        day = Math.round(value)
        dayToken = n
        break
      }
    }
    if (day === null) continue
    let year = ty
    const yearToken = tokens.find((tk) => /^(19|20)\d{2}$/.test(tk.raw))
    if (yearToken) {
      year = Number(yearToken.raw)
      consumed.add(yearToken.index)
    }
    let candidate = iso(year, monthIndex, day)
    // A spoken date without a year means the most recent one, never a future date.
    if (!yearToken && candidate > today) candidate = iso(year - 1, monthIndex, day)
    consumed.add(tokens[i].index)
    if (dayToken) consumed.add(dayToken.index)
    return { from: candidate, to: candidate, consumed }
  }

  // "28/08/2026" or "28-08"
  for (const t of tokens) {
    const m = t.raw.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/)
    if (!m) continue
    const day = Number(m[1])
    const month = Number(m[2]) - 1
    let year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : ty
    if (day < 1 || day > 31 || month < 0 || month > 11) continue
    let candidate = iso(year, month, day)
    if (!m[3] && candidate > today) candidate = iso(--year, month, day)
    consumed.add(t.index)
    return { from: candidate, to: candidate, consumed }
  }

  return { consumed }
}

// ---------------------------------------------------------------- entities

function matchCustomer(
  tokens: Token[],
  consumed: Set<number>,
  customers: VoiceCustomer[],
): { customer: VoiceCustomer; consumed: Set<number> } | null {
  const free = tokens.filter((t) => !consumed.has(t.index) && !STOPWORDS.has(t.key))
  let best: { customer: VoiceCustomer; used: number[]; score: number } | null = null

  for (const customer of customers) {
    const nameParts = customer.name.split(/\s+/).filter(Boolean)
    for (const part of nameParts) {
      const partKey = key(part)
      if (partKey.length < 3) continue
      for (const t of free) {
        if (t.key.length < 3) continue
        if (!looseMatch(t.raw, part)) continue
        const score = partKey.length + (t.key === partKey ? 1 : 0)
        if (!best || score > best.score) best = { customer, used: [t.index], score }
      }
    }
    // Two-word names spoken together: "ramesh kumar"
    for (let i = 0; i < free.length - 1; i++) {
      const pair = `${free[i].raw} ${free[i + 1].raw}`
      if (looseMatch(pair, customer.name)) {
        const score = key(customer.name).length + 2
        if (!best || score > best.score) {
          best = { customer, used: [free[i].index, free[i + 1].index], score }
        }
      }
    }
  }

  if (!best) return null
  const next = new Set(consumed)
  for (const i of best.used) next.add(i)
  return { customer: best.customer, consumed: next }
}

function matchAccount(
  tokens: Token[],
  consumed: Set<number>,
  accounts: VoiceAccount[],
): { account: VoiceAccount; consumed: Set<number> } | null {
  const free = tokens.filter((t) => !consumed.has(t.index))
  for (const account of accounts) {
    const spellings = [account.name, ...(ACCOUNT_ALIASES[account.name.toLowerCase()] ?? [])]
    for (const spelling of spellings) {
      const spellingKey = key(spelling)
      if (spellingKey.length < 3) continue
      for (let i = 0; i < free.length; i++) {
        const single = free[i]
        const pair = i < free.length - 1 ? `${single.raw} ${free[i + 1].raw}` : null
        if (looseMatch(single.raw, spelling)) {
          const next = new Set(consumed)
          next.add(single.index)
          return { account, consumed: next }
        }
        if (pair && looseMatch(pair, spelling)) {
          const next = new Set(consumed)
          next.add(single.index)
          next.add(free[i + 1].index)
          return { account, consumed: next }
        }
      }
    }
  }
  return null
}

function matchMode(
  tokens: Token[],
  consumed: Set<number>,
): { mode: PayMode; consumed: Set<number> } | null {
  for (const t of tokens) {
    if (consumed.has(t.index)) continue
    for (const entry of MODE_WORDS) {
      if (entry.keys.has(t.key)) {
        const next = new Set(consumed)
        next.add(t.index)
        return { mode: entry.mode, consumed: next }
      }
    }
  }
  return null
}

const hasAny = (tokens: Token[], set: Set<string>) => tokens.some((t) => set.has(t.key))

// ---------------------------------------------------------------- main

export function parseVoice(transcript: string, ctx: VoiceContext): VoiceIntent {
  const tokens = tokenize(transcript)
  if (!tokens.length) return { kind: 'unknown', transcript, reason: 'not_understood' }

  // Dates are read first: in "28 August ko Ramesh ne kya diya", the 28 is a date, not ₹28.
  const dateResult = parseDateRange(tokens, ctx.today)
  const amountResult = parseAmount(tokens.filter((t) => !dateResult.consumed.has(t.index)))

  let consumed = new Set<number>([...dateResult.consumed])
  const modeMatch = matchMode(tokens, consumed)
  if (modeMatch) consumed = modeMatch.consumed
  const accountMatch = matchAccount(tokens, consumed, ctx.accounts)
  if (accountMatch) consumed = accountMatch.consumed

  // Number words are only "used up" once we know this is not a customer's name.
  const withAmount = new Set([...consumed, ...amountResult.consumed])
  const customerMatch =
    matchCustomer(tokens, withAmount, ctx.customers) ??
    matchCustomer(tokens, consumed, ctx.customers)
  if (customerMatch) consumed = new Set([...customerMatch.consumed, ...amountResult.consumed])
  else consumed = withAmount

  const saysPayment = hasAny(tokens, PAYMENT_WORDS)
  const saysPurchase = hasAny(tokens, PURCHASE_WORDS)
  const saysSearch = hasAny(tokens, SEARCH_WORDS)
  const saysOpen = hasAny(tokens, OPEN_WORDS)
  const saysKhata = hasAny(tokens, KHATA_WORDS)
  const saysTransactions = hasAny(tokens, TRANSACTION_WORDS)
  const saysQuestion = hasAny(tokens, QUESTION_WORDS)

  const wantsToLook =
    saysSearch || saysOpen || saysTransactions || saysQuestion || saysKhata

  // ---- open a customer's khata
  if (saysKhata && (saysOpen || saysSearch) && amountResult.amount === null) {
    if (!customerMatch) return { kind: 'unknown', transcript, reason: 'no_customer' }
    return {
      kind: 'open_customer',
      transcript,
      customerId: customerMatch.customer.id,
      customerName: customerMatch.customer.name,
    }
  }
  if (saysOpen && !saysKhata && amountResult.amount === null && customerMatch) {
    return {
      kind: 'open_customer',
      transcript,
      customerId: customerMatch.customer.id,
      customerName: customerMatch.customer.name,
    }
  }

  // ---- a search: any "show me" phrasing, or a date with no amount
  if (wantsToLook && amountResult.amount === null) {
    const query: TransactionQuery = {}
    if (customerMatch) query.customer_id = customerMatch.customer.id
    if (dateResult.from) query.date_from = dateResult.from
    if (dateResult.to) query.date_to = dateResult.to
    if (saysPayment && !saysPurchase) query.transaction_type = 'payment'
    if (saysPurchase && !saysPayment) query.transaction_type = 'purchase'
    if (modeMatch) query.payment_method = modeMatch.mode
    if (accountMatch) query.payment_account_id = accountMatch.account.id
    const meaningful =
      query.customer_id ||
      query.date_from ||
      query.transaction_type ||
      query.payment_method ||
      query.payment_account_id
    if (!meaningful) return { kind: 'unknown', transcript, reason: 'not_understood' }
    return {
      kind: 'search',
      transcript,
      query,
      customerName: customerMatch?.customer.name,
      accountName: accountMatch?.account.name,
    }
  }

  // ---- a new entry
  if (amountResult.amount === null) {
    return {
      kind: 'unknown',
      transcript,
      reason: customerMatch ? 'no_amount' : 'not_understood',
    }
  }
  if (!customerMatch) return { kind: 'unknown', transcript, reason: 'no_customer' }

  const date = dateResult.from ?? ctx.today
  const isPurchase = saysPurchase && !saysPayment

  if (isPurchase) {
    const leftovers = tokens
      .filter((t) => !consumed.has(t.index))
      .filter((t) => !STOPWORDS.has(t.key))
      .filter((t) => !PURCHASE_WORDS.has(t.key) && !PAYMENT_WORDS.has(t.key))
      .map((t) => t.raw)
    return {
      kind: 'add_purchase',
      transcript,
      customerId: customerMatch.customer.id,
      customerName: customerMatch.customer.name,
      amount: amountResult.amount,
      description: leftovers.length ? leftovers.join(' ') : undefined,
      date,
    }
  }

  // Anything else with a customer and an amount is money coming in — including
  // "HDFC mein transfer kiye", where the account itself implies the mode.
  const mode: PayMode =
    modeMatch?.mode ??
    (accountMatch
      ? accountMatch.account.type === 'upi'
        ? 'upi'
        : accountMatch.account.type === 'bank'
          ? 'bank'
          : accountMatch.account.type === 'cash'
            ? 'cash'
            : 'other'
      : 'cash')

  const account =
    accountMatch?.account ??
    (mode === 'cash' ? ctx.accounts.find((a) => a.type === 'cash') : undefined)

  return {
    kind: 'add_payment',
    transcript,
    customerId: customerMatch.customer.id,
    customerName: customerMatch.customer.name,
    amount: amountResult.amount,
    mode,
    accountId: account?.id,
    accountName: account?.name,
    date,
  }
}
