import { db, type Txn } from './db'

/** Purchases and opening balances increase what the customer owes; payments reduce it. */
export function signedAmount(t: Txn): number {
  switch (t.type) {
    case 'payment':
      return -Math.abs(t.amount)
    case 'adjustment':
      return t.amount // may be negative
    default:
      return Math.abs(t.amount)
  }
}

export function sortLedger(txns: Txn[]): Txn[] {
  return [...txns].sort(
    (a, b) =>
      a.transactionDate.localeCompare(b.transactionDate) || a.createdAt - b.createdAt,
  )
}

export interface LedgerRow {
  txn: Txn
  balanceAfter: number
}

/** Oldest first, each row carrying the running balance as of that entry. */
export function runningBalances(txns: Txn[]): LedgerRow[] {
  let bal = 0
  return sortLedger(txns).map((txn) => {
    bal += signedAmount(txn)
    return { txn, balanceAfter: bal }
  })
}

export function balanceOf(txns: Txn[]): number {
  return txns.reduce((sum, t) => sum + signedAmount(t), 0)
}

export async function liveTransactions(customerId: string): Promise<Txn[]> {
  const rows = await db.transactions.where('customerId').equals(customerId).toArray()
  return rows.filter((t) => !t.deletedAt)
}

/** Balance for every customer in one pass — the customer list and dashboard both need it. */
export async function allBalances(): Promise<Map<string, number>> {
  const txns = await db.transactions.toArray()
  const map = new Map<string, number>()
  for (const t of txns) {
    if (t.deletedAt) continue
    map.set(t.customerId, (map.get(t.customerId) ?? 0) + signedAmount(t))
  }
  return map
}
