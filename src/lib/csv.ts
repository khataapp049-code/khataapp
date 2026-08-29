import { db } from './db'

function esc(v: unknown): string {
  const s = v === undefined || v === null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

function toCsv(rows: ReadonlyArray<object>, columns: string[]): string {
  const lines = [columns.join(',')]
  for (const r of rows)
    lines.push(columns.map((c) => esc((r as Record<string, unknown>)[c])).join(','))
  return lines.join('\n')
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Three files, openable in Excel — the shopkeeper is never locked in. */
export async function exportCsv() {
  const [customers, txns, accounts] = await Promise.all([
    db.customers.toArray(),
    db.transactions.toArray(),
    db.paymentAccounts.toArray(),
  ])
  const accName = new Map(accounts.map((a) => [a.id, a.name]))
  const custName = new Map(customers.map((c) => [c.id, c.name]))

  download(
    'customers.csv',
    toCsv(
      customers.filter((c) => !c.deletedAt),
      ['id', 'name', 'phone', 'village', 'notes', 'createdAt'],
    ),
  )
  download(
    'payment-accounts.csv',
    toCsv(accounts, ['id', 'name', 'type', 'isActive', 'sortOrder', 'createdAt']),
  )
  download(
    'transactions.csv',
    toCsv(
      txns
        .filter((t) => !t.deletedAt)
        .map((t) => ({
          ...t,
          customer: custName.get(t.customerId) ?? '',
          account: t.paymentAccountId ? (accName.get(t.paymentAccountId) ?? '') : '',
        })),
      [
        'id',
        'customer',
        'transactionDate',
        'type',
        'amount',
        'description',
        'paymentMode',
        'account',
        'notes',
        'createdAt',
      ],
    ),
  )
}
