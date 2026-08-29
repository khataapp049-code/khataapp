// Run with: npm test
import assert from 'node:assert/strict'
import {
  applyQuery,
  byAccount,
  isEmptyQuery,
  matchesTransactionQuery,
  summarize,
} from '../src/lib/query.ts'
import type { Txn } from '../src/lib/db.ts'

let seq = 0
const txn = (p: Partial<Txn>): Txn => ({
  id: `t${++seq}`,
  customerId: 'c1',
  type: 'purchase',
  amount: 1000,
  transactionDate: '2026-08-28',
  createdAt: seq,
  updatedAt: seq,
  deviceId: 'd',
  syncStatus: 'pending',
  ...p,
})

const rows: Txn[] = [
  txn({ id: 'p1', customerId: 'c1', type: 'purchase', amount: 25000, transactionDate: '2026-08-05' }),
  txn({ id: 'pay1', customerId: 'c1', type: 'payment', amount: 5000, transactionDate: '2026-08-12', paymentMode: 'cash', paymentAccountId: 'a-cash' }),
  txn({ id: 'pay2', customerId: 'c1', type: 'payment', amount: 3000, transactionDate: '2026-08-19', paymentMode: 'upi', paymentAccountId: 'a-hdfc' }),
  txn({ id: 'p2', customerId: 'c2', type: 'purchase', amount: 8000, transactionDate: '2026-08-28' }),
  txn({ id: 'pay3', customerId: 'c2', type: 'payment', amount: 2000, transactionDate: '2026-08-28', paymentMode: 'bank', paymentAccountId: 'a-hdfc' }),
  txn({ id: 'gone', customerId: 'c2', type: 'payment', amount: 9999, transactionDate: '2026-08-28', deletedAt: 1 }),
]

const ids = (q: Parameters<typeof applyQuery>[1]) => applyQuery(rows, q).map((t) => t.id)

// 1. everything on one date
assert.deepEqual(ids({ date_from: '2026-08-28', date_to: '2026-08-28' }).sort(), ['p2', 'pay3'])
// 2. everything for one customer
assert.deepEqual(ids({ customer_id: 'c1' }).sort(), ['p1', 'pay1', 'pay2'])
// 3. one customer on one date
assert.deepEqual(ids({ customer_id: 'c2', date_from: '2026-08-28', date_to: '2026-08-28' }).sort(), ['p2', 'pay3'])
// 4. payments on a date
assert.deepEqual(ids({ date_from: '2026-08-28', date_to: '2026-08-28', transaction_type: 'payment' }), ['pay3'])
// 5. purchases on a date
assert.deepEqual(ids({ date_from: '2026-08-28', date_to: '2026-08-28', transaction_type: 'purchase' }), ['p2'])
// 6. by payment account
assert.deepEqual(ids({ payment_account_id: 'a-hdfc' }).sort(), ['pay2', 'pay3'])
// 6b. by payment method
assert.deepEqual(ids({ payment_method: 'cash' }), ['pay1'])
// 7. a date range
assert.deepEqual(ids({ date_from: '2026-08-12', date_to: '2026-08-19' }).sort(), ['pay1', 'pay2'])

// deleted rows are invisible to every query
assert.equal(ids({}).includes('gone'), false)
assert.equal(matchesTransactionQuery(rows[5], {}), false)

// 'all' behaves as no filter at all
assert.deepEqual(ids({ transaction_type: 'all', payment_method: 'all' }).length, 5)

// newest first
assert.deepEqual(ids({ customer_id: 'c1' }), ['pay2', 'pay1', 'p1'])

// free text hits description and notes
assert.deepEqual(
  applyQuery([txn({ id: 'x', description: 'LG Cooler' }), txn({ id: 'y', notes: 'purani diary' })], { text: 'cool' }).map((t) => t.id),
  ['x'],
)

// summary totals for a filtered set
{
  const s = summarize(applyQuery(rows, { customer_id: 'c1' }))
  assert.equal(s.count, 3)
  assert.equal(s.purchases, 25000)
  assert.equal(s.payments, 8000)
  assert.equal(s.net, 8000 - 25000)
}
{
  const s = summarize(applyQuery(rows, { date_from: '2026-08-28', date_to: '2026-08-28' }))
  assert.equal(s.count, 2)
  assert.equal(s.payments, 2000)
  assert.equal(s.purchases, 8000)
}

// per-account collection totals
{
  const map = byAccount(applyQuery(rows, {}))
  assert.equal(map.get('a-hdfc'), 5000)
  assert.equal(map.get('a-cash'), 5000)
}

assert.equal(isEmptyQuery({}), true)
assert.equal(isEmptyQuery({ transaction_type: 'all' }), true)
assert.equal(isEmptyQuery({ customer_id: 'c1' }), false)

console.log('transaction query layer: all assertions passed')
