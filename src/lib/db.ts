import Dexie, { type Table } from 'dexie'

export type TxnType = 'purchase' | 'payment' | 'opening_balance' | 'adjustment'
export type PayMode = 'cash' | 'upi' | 'bank' | 'other'
export type SyncStatus = 'pending' | 'synced' | 'failed'

export interface Customer {
  id: string
  name: string
  phone: string
  village?: string
  notes?: string
  createdAt: number
  updatedAt: number
  deletedAt?: number | null
  syncStatus: SyncStatus
}

export interface Txn {
  id: string
  customerId: string
  type: TxnType
  /** Always stored as a positive rupee amount, except `adjustment` which may be negative. */
  amount: number
  description?: string
  /** YYYY-MM-DD, the date the shopkeeper says it happened. */
  transactionDate: string
  paymentMode?: PayMode
  paymentAccountId?: string
  notes?: string
  createdAt: number
  updatedAt: number
  deletedAt?: number | null
  deviceId: string
  syncStatus: SyncStatus
}

export interface PaymentAccount {
  id: string
  name: string
  type: 'cash' | 'bank' | 'upi' | 'other'
  isActive: number // 0/1 so Dexie can index it
  sortOrder: number
  createdAt: number
  updatedAt: number
  syncStatus: SyncStatus
}

export interface Setting {
  key: string
  value: string
}

export interface AuditLog {
  id: string
  entityType: 'customer' | 'transaction' | 'payment_account'
  entityId: string
  action: 'create' | 'update' | 'delete'
  oldValue?: string
  newValue?: string
  createdAt: number
}

class KhataDB extends Dexie {
  customers!: Table<Customer, string>
  transactions!: Table<Txn, string>
  paymentAccounts!: Table<PaymentAccount, string>
  settings!: Table<Setting, string>
  auditLogs!: Table<AuditLog, string>

  constructor() {
    super('khata')
    this.version(1).stores({
      customers: 'id, name, phone, updatedAt, deletedAt',
      transactions:
        'id, customerId, transactionDate, type, paymentAccountId, syncStatus, deletedAt, [customerId+transactionDate]',
      paymentAccounts: 'id, isActive, sortOrder',
      settings: 'key',
      auditLogs: 'id, entityType, entityId, createdAt',
    })
    // v2: payment accounts joined the sync set, so they need the same stamps.
    this.version(2)
      .stores({
        customers: 'id, name, phone, updatedAt, deletedAt',
        transactions:
          'id, customerId, transactionDate, type, paymentAccountId, syncStatus, deletedAt, [customerId+transactionDate]',
        paymentAccounts: 'id, isActive, sortOrder, updatedAt',
        settings: 'key',
        auditLogs: 'id, entityType, entityId, createdAt',
      })
      .upgrade((tx) =>
        tx
          .table('paymentAccounts')
          .toCollection()
          .modify((a: PaymentAccount) => {
            a.updatedAt = a.createdAt
            a.syncStatus = 'pending'
          }),
      )
  }
}

export const db = new KhataDB()

export const newId = () =>
  (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`)

export function getDeviceId(): string {
  let id = localStorage.getItem('khata.deviceId')
  if (!id) {
    id = newId()
    localStorage.setItem('khata.deviceId', id)
  }
  return id
}

export async function audit(
  entityType: AuditLog['entityType'],
  entityId: string,
  action: AuditLog['action'],
  oldValue?: unknown,
  newValue?: unknown,
) {
  await db.auditLogs.add({
    id: newId(),
    entityType,
    entityId,
    action,
    oldValue: oldValue === undefined ? undefined : JSON.stringify(oldValue),
    newValue: newValue === undefined ? undefined : JSON.stringify(newValue),
    createdAt: Date.now(),
  })
}

const DEFAULT_ACCOUNTS: Array<Omit<PaymentAccount, 'id' | 'createdAt' | 'updatedAt' | 'syncStatus'>> = [
  { name: 'Cash', type: 'cash', isActive: 1, sortOrder: 0 },
  { name: 'SBI', type: 'bank', isActive: 1, sortOrder: 1 },
  { name: 'HDFC', type: 'bank', isActive: 1, sortOrder: 2 },
  { name: 'PhonePe', type: 'upi', isActive: 1, sortOrder: 3 },
  { name: 'Google Pay', type: 'upi', isActive: 1, sortOrder: 4 },
]

export async function ensureSeed() {
  const count = await db.paymentAccounts.count()
  if (count > 0) return
  const now = Date.now()
  await db.paymentAccounts.bulkAdd(
    DEFAULT_ACCOUNTS.map((a) => ({
      ...a,
      id: newId(),
      createdAt: now,
      updatedAt: now,
      syncStatus: 'pending' as const,
    })),
  )
}
