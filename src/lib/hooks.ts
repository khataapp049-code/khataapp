import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Customer, type Txn } from './db'
import { signedAmount } from './ledger'
import { digits } from './format'

export interface CustomerWithBalance extends Customer {
  balance: number
  lastActivity: number
}

/** One pass over the whole store; small enough for a single shop's book. */
export function useCustomersWithBalance(): CustomerWithBalance[] | undefined {
  return useLiveQuery(async () => {
    const [customers, txns] = await Promise.all([
      db.customers.toArray(),
      db.transactions.toArray(),
    ])
    const balances = new Map<string, number>()
    const last = new Map<string, number>()
    for (const t of txns) {
      if (t.deletedAt) continue
      balances.set(t.customerId, (balances.get(t.customerId) ?? 0) + signedAmount(t))
      last.set(t.customerId, Math.max(last.get(t.customerId) ?? 0, t.createdAt))
    }
    return customers
      .filter((c) => !c.deletedAt)
      .map((c) => ({
        ...c,
        balance: balances.get(c.id) ?? 0,
        lastActivity: Math.max(last.get(c.id) ?? 0, c.updatedAt),
      }))
  }, [])
}

export function useCustomer(id?: string): Customer | undefined | null {
  return useLiveQuery(async () => (id ? ((await db.customers.get(id)) ?? null) : null), [id])
}

export function useTransactions(customerId?: string): Txn[] | undefined {
  return useLiveQuery(async () => {
    if (!customerId) return []
    const rows = await db.transactions.where('customerId').equals(customerId).toArray()
    return rows.filter((t) => !t.deletedAt)
  }, [customerId])
}

export function usePaymentAccounts() {
  return useLiveQuery(
    async () =>
      (await db.paymentAccounts.toArray())
        .filter((a) => a.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [],
  )
}

/** Matches on name (partial, case-insensitive), phone digits, or village. */
export function matchesQuery(c: Customer, q: string): boolean {
  const query = q.trim().toLowerCase()
  if (!query) return true
  const d = digits(query)
  if (d && digits(c.phone).includes(d)) return true
  return (
    c.name.toLowerCase().includes(query) ||
    (c.village ?? '').toLowerCase().includes(query)
  )
}
