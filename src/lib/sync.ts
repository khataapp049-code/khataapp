import { db, type Customer, type PaymentAccount, type Txn } from './db'
import { supabase, isConfigured } from './supabase'
import { decideMerge, nextWatermark, pendingRows, PULL_OVERLAP_MS } from './syncMerge'

/**
 * Backup sync: local IndexedDB is the working copy, Postgres is the safety net.
 * Nothing here blocks a write — the shopkeeper's entry is already saved before sync runs.
 */

const WATERMARK_KEY = 'khata.sync.watermark'
const LAST_SYNC_KEY = 'khata.sync.lastAt'

export interface SyncResult {
  pushed: number
  pulled: number
  at: number
}

export class NotSignedIn extends Error {}

// ---------- row mapping (camelCase on the device, snake_case in Postgres) ----------

const toRemoteCustomer = (c: Customer, userId: string) => ({
  id: c.id,
  user_id: userId,
  name: c.name,
  phone: c.phone,
  village: c.village ?? null,
  notes: c.notes ?? null,
  created_at: c.createdAt,
  updated_at: c.updatedAt,
  deleted_at: c.deletedAt ?? null,
})

const fromRemoteCustomer = (r: Record<string, unknown>): Customer => ({
  id: String(r.id),
  name: String(r.name ?? ''),
  phone: String(r.phone ?? ''),
  village: (r.village as string) ?? undefined,
  notes: (r.notes as string) ?? undefined,
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
  deletedAt: r.deleted_at === null ? null : Number(r.deleted_at),
  syncStatus: 'synced',
})

const toRemoteTxn = (t: Txn, userId: string) => ({
  id: t.id,
  user_id: userId,
  customer_id: t.customerId,
  type: t.type,
  amount: t.amount,
  description: t.description ?? null,
  transaction_date: t.transactionDate,
  payment_mode: t.paymentMode ?? null,
  payment_account_id: t.paymentAccountId ?? null,
  notes: t.notes ?? null,
  created_at: t.createdAt,
  updated_at: t.updatedAt,
  deleted_at: t.deletedAt ?? null,
  device_id: t.deviceId,
})

const fromRemoteTxn = (r: Record<string, unknown>): Txn => ({
  id: String(r.id),
  customerId: String(r.customer_id),
  type: r.type as Txn['type'],
  amount: Number(r.amount),
  description: (r.description as string) ?? undefined,
  transactionDate: String(r.transaction_date),
  paymentMode: (r.payment_mode as Txn['paymentMode']) ?? undefined,
  paymentAccountId: (r.payment_account_id as string) ?? undefined,
  notes: (r.notes as string) ?? undefined,
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
  deletedAt: r.deleted_at === null ? null : Number(r.deleted_at),
  deviceId: String(r.device_id ?? ''),
  syncStatus: 'synced',
})

const toRemoteAccount = (a: PaymentAccount, userId: string) => ({
  id: a.id,
  user_id: userId,
  name: a.name,
  type: a.type,
  is_active: a.isActive,
  sort_order: a.sortOrder,
  created_at: a.createdAt,
  updated_at: a.updatedAt,
})

const fromRemoteAccount = (r: Record<string, unknown>): PaymentAccount => ({
  id: String(r.id),
  name: String(r.name ?? ''),
  type: r.type as PaymentAccount['type'],
  isActive: Number(r.is_active) ? 1 : 0,
  sortOrder: Number(r.sort_order ?? 0),
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
  syncStatus: 'synced',
})

// ---------- auth ----------

export async function currentUserEmail(): Promise<string | null> {
  const client = supabase()
  if (!client) return null
  const { data } = await client.auth.getSession()
  return data.session?.user.email ?? null
}

export async function signIn(email: string, password: string): Promise<void> {
  const client = supabase()
  if (!client) throw new Error('Supabase is not configured')
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
}

export async function signOut(): Promise<void> {
  await supabase()?.auth.signOut()
}

// ---------- counts & timestamps ----------

export async function pendingCount(): Promise<number> {
  const [customers, txns, accounts] = await Promise.all([
    db.customers.toArray(),
    db.transactions.toArray(),
    db.paymentAccounts.toArray(),
  ])
  return (
    pendingRows(customers).length + pendingRows(txns).length + pendingRows(accounts).length
  )
}

export const lastSyncAt = (): number => Number(localStorage.getItem(LAST_SYNC_KEY) || 0)

// ---------- the sync itself ----------

async function push(userId: string): Promise<number> {
  const client = supabase()!
  let pushed = 0

  const customers = pendingRows(await db.customers.toArray())
  if (customers.length) {
    const { error } = await client
      .from('customers')
      .upsert(customers.map((c) => toRemoteCustomer(c, userId)))
    if (error) throw error
    await Promise.all(
      customers.map((c) =>
        db.customers.where('id').equals(c.id).modify((row) => {
          // Only clear the flag if nothing was edited while the request was in flight.
          if (row.updatedAt === c.updatedAt) row.syncStatus = 'synced'
        }),
      ),
    )
    pushed += customers.length
  }

  const txns = pendingRows(await db.transactions.toArray())
  if (txns.length) {
    const { error } = await client
      .from('transactions')
      .upsert(txns.map((t) => toRemoteTxn(t, userId)))
    if (error) throw error
    await Promise.all(
      txns.map((t) =>
        db.transactions.where('id').equals(t.id).modify((row) => {
          if (row.updatedAt === t.updatedAt) row.syncStatus = 'synced'
        }),
      ),
    )
    pushed += txns.length
  }

  const accounts = pendingRows(await db.paymentAccounts.toArray())
  if (accounts.length) {
    const { error } = await client
      .from('payment_accounts')
      .upsert(accounts.map((a) => toRemoteAccount(a, userId)))
    if (error) throw error
    await Promise.all(
      accounts.map((a) =>
        db.paymentAccounts.where('id').equals(a.id).modify((row) => {
          if (row.updatedAt === a.updatedAt) row.syncStatus = 'synced'
        }),
      ),
    )
    pushed += accounts.length
  }

  return pushed
}

async function pull(): Promise<number> {
  const client = supabase()!
  const since = Math.max(0, Number(localStorage.getItem(WATERMARK_KEY) || 0) - PULL_OVERLAP_MS)
  let pulled = 0
  let watermark = Number(localStorage.getItem(WATERMARK_KEY) || 0)

  const tables = [
    {
      remote: 'customers',
      apply: async (rows: Record<string, unknown>[]) => {
        for (const raw of rows) {
          const remote = fromRemoteCustomer(raw)
          const local = await db.customers.get(remote.id)
          if (decideMerge(local, remote) === 'take-remote') await db.customers.put(remote)
        }
      },
    },
    {
      remote: 'transactions',
      apply: async (rows: Record<string, unknown>[]) => {
        for (const raw of rows) {
          const remote = fromRemoteTxn(raw)
          const local = await db.transactions.get(remote.id)
          if (decideMerge(local, remote) === 'take-remote') await db.transactions.put(remote)
        }
      },
    },
    {
      remote: 'payment_accounts',
      apply: async (rows: Record<string, unknown>[]) => {
        for (const raw of rows) {
          const remote = fromRemoteAccount(raw)
          const local = await db.paymentAccounts.get(remote.id)
          if (decideMerge(local, remote) === 'take-remote') await db.paymentAccounts.put(remote)
        }
      },
    },
  ]

  for (const table of tables) {
    const { data, error } = await client
      .from(table.remote)
      .select('*')
      .gt('updated_at', since)
      .order('updated_at', { ascending: true })
    if (error) throw error
    const rows = (data ?? []) as Record<string, unknown>[]
    if (!rows.length) continue
    await table.apply(rows)
    pulled += rows.length
    watermark = nextWatermark(
      rows.map((r) => ({ id: String(r.id), updatedAt: Number(r.updated_at) })),
      watermark,
    )
  }

  localStorage.setItem(WATERMARK_KEY, String(watermark))
  return pulled
}

export async function syncNow(): Promise<SyncResult> {
  const client = supabase()
  if (!client) throw new Error('Supabase is not configured')
  const { data } = await client.auth.getSession()
  const userId = data.session?.user.id
  if (!userId) throw new NotSignedIn('Not signed in')

  const pushed = await push(userId)
  const pulled = await pull()
  const at = Date.now()
  localStorage.setItem(LAST_SYNC_KEY, String(at))
  return { pushed, pulled, at }
}

/** Clears the pull watermark so the next sync re-downloads everything — used by restore. */
export function resetWatermark() {
  localStorage.removeItem(WATERMARK_KEY)
}

/**
 * Background sync: on start, when the network returns, and every couple of minutes if there
 * is anything waiting. Silent by design — failures just leave rows pending for next time.
 */
export function startAutoSync(): () => void {
  if (!isConfigured()) return () => {}
  let running = false

  const attempt = async (force = false) => {
    if (running || !navigator.onLine) return
    if (!force && (await pendingCount()) === 0) return
    running = true
    try {
      await syncNow()
    } catch {
      // Offline, paused project, or signed out — the khata is unaffected.
    } finally {
      running = false
    }
  }

  void attempt(true)
  const onOnline = () => void attempt(true)
  window.addEventListener('online', onOnline)
  const timer = window.setInterval(() => void attempt(), 120_000)

  return () => {
    window.removeEventListener('online', onOnline)
    window.clearInterval(timer)
  }
}
