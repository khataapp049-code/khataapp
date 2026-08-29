import type { PayMode, Txn, TxnType } from './db.ts'

/**
 * The one transaction query shape. Both the Transactions screen's filters and the voice
 * commands build this object and run it through `applyQuery`, so the two can never drift
 * apart. Field names match the addendum's spec deliberately.
 */
export interface TransactionQuery {
  customer_id?: string
  date_from?: string // YYYY-MM-DD, inclusive
  date_to?: string // YYYY-MM-DD, inclusive
  transaction_type?: TxnType | 'all'
  payment_method?: PayMode | 'all'
  payment_account_id?: string
  /** Free text over description and notes. */
  text?: string
}

export const EMPTY_QUERY: TransactionQuery = {}

export function isEmptyQuery(q: TransactionQuery): boolean {
  return !(
    q.customer_id ||
    q.date_from ||
    q.date_to ||
    (q.transaction_type && q.transaction_type !== 'all') ||
    (q.payment_method && q.payment_method !== 'all') ||
    q.payment_account_id ||
    q.text?.trim()
  )
}

/** Dates are stored as YYYY-MM-DD, so string comparison is date comparison. */
export function matchesTransactionQuery(t: Txn, q: TransactionQuery): boolean {
  if (t.deletedAt) return false
  if (q.customer_id && t.customerId !== q.customer_id) return false
  if (q.date_from && t.transactionDate < q.date_from) return false
  if (q.date_to && t.transactionDate > q.date_to) return false
  if (q.transaction_type && q.transaction_type !== 'all' && t.type !== q.transaction_type)
    return false
  if (q.payment_method && q.payment_method !== 'all' && t.paymentMode !== q.payment_method)
    return false
  if (q.payment_account_id && t.paymentAccountId !== q.payment_account_id) return false
  if (q.text?.trim()) {
    const needle = q.text.trim().toLowerCase()
    const hay = `${t.description ?? ''} ${t.notes ?? ''}`.toLowerCase()
    if (!hay.includes(needle)) return false
  }
  return true
}

/** Newest first — what a shopkeeper wants when he asks "aaj ka kya hua". */
export function applyQuery(txns: Txn[], q: TransactionQuery): Txn[] {
  return txns
    .filter((t) => matchesTransactionQuery(t, q))
    .sort(
      (a, b) =>
        b.transactionDate.localeCompare(a.transactionDate) || b.createdAt - a.createdAt,
    )
}

export interface QuerySummary {
  count: number
  payments: number
  purchases: number
  openingBalances: number
  adjustments: number
  /** Money in minus money out, over the filtered set. */
  net: number
}

export function summarize(txns: Txn[]): QuerySummary {
  const s: QuerySummary = {
    count: txns.length,
    payments: 0,
    purchases: 0,
    openingBalances: 0,
    adjustments: 0,
    net: 0,
  }
  for (const t of txns) {
    const amt = Math.abs(t.amount)
    if (t.type === 'payment') {
      s.payments += amt
      s.net += amt
    } else if (t.type === 'purchase') {
      s.purchases += amt
      s.net -= amt
    } else if (t.type === 'opening_balance') {
      s.openingBalances += amt
    } else {
      s.adjustments += t.amount
    }
  }
  return s
}

/** Totals per payment account — "kitna HDFC mein aaya" over any filtered set. */
export function byAccount(txns: Txn[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const t of txns) {
    if (t.type !== 'payment') continue
    const key = t.paymentAccountId ?? 'none'
    out.set(key, (out.get(key) ?? 0) + Math.abs(t.amount))
  }
  return out
}
