import { audit, db, getDeviceId, newId, type PayMode, type Txn, type TxnType } from './db'

export interface NewTransaction {
  customerId: string
  type: TxnType
  amount: number
  description?: string
  transactionDate: string
  paymentMode?: PayMode
  paymentAccountId?: string
  notes?: string
}

/**
 * The single place a new entry is written, so a voice entry and a typed entry produce
 * byte-identical rows (and identical audit trail).
 */
export async function saveTransaction(input: NewTransaction): Promise<Txn> {
  const now = Date.now()
  const txn: Txn = {
    id: newId(),
    customerId: input.customerId,
    type: input.type,
    amount: input.amount,
    description: input.description?.trim() || undefined,
    transactionDate: input.transactionDate,
    paymentMode: input.type === 'payment' ? input.paymentMode : undefined,
    paymentAccountId: input.type === 'payment' ? input.paymentAccountId : undefined,
    notes: input.notes?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
    deviceId: getDeviceId(),
    syncStatus: 'pending',
  }
  await db.transactions.add(txn)
  await audit('transaction', txn.id, 'create', undefined, txn)
  await db.customers.update(input.customerId, { updatedAt: now, syncStatus: 'pending' })
  return txn
}
