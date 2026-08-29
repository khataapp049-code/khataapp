import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type PayMode, type TxnType } from '../lib/db'
import { applyQuery, summarize, type TransactionQuery, isEmptyQuery } from '../lib/query'
import { money, shortDate, todayISO } from '../lib/format'
import { usePaymentAccounts } from '../lib/hooks'
import { useI18n } from '../i18n'
import { VoiceButton } from '../components/VoiceButton'

type DatePreset = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'custom'

function shift(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  const p = (n: number) => String(n).padStart(2, '0')
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`
}

function rangeFor(preset: DatePreset, today: string): { from?: string; to?: string } {
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case 'yesterday':
      return { from: shift(today, -1), to: shift(today, -1) }
    case 'week':
      return { from: shift(today, -6), to: today }
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today }
    default:
      return {}
  }
}

const ICONS: Record<TxnType, string> = {
  purchase: '📦',
  payment: '💰',
  opening_balance: '📖',
  adjustment: '⚙️',
}

export function Transactions() {
  const { t, lang } = useI18n()
  const nav = useNavigate()
  const location = useLocation()
  const today = todayISO()
  const incoming = (location.state as { query?: TransactionQuery } | null)?.query

  const [preset, setPreset] = useState<DatePreset>(incoming?.date_from ? 'custom' : 'all')
  const [from, setFrom] = useState(incoming?.date_from ?? today)
  const [to, setTo] = useState(incoming?.date_to ?? today)
  const [customerId, setCustomerId] = useState(incoming?.customer_id ?? '')
  const [type, setType] = useState<TxnType | 'all'>(incoming?.transaction_type ?? 'all')
  const [mode, setMode] = useState<PayMode | 'all'>(incoming?.payment_method ?? 'all')
  const [accountId, setAccountId] = useState(incoming?.payment_account_id ?? '')

  const customers = useLiveQuery(
    async () => (await db.customers.toArray()).filter((c) => !c.deletedAt).sort((a, b) => a.name.localeCompare(b.name)),
    [],
  )
  const accounts = usePaymentAccounts()
  const txns = useLiveQuery(async () => db.transactions.toArray(), [])

  const query: TransactionQuery = useMemo(() => {
    const range = preset === 'custom' ? { from, to } : rangeFor(preset, today)
    return {
      customer_id: customerId || undefined,
      date_from: range.from,
      date_to: range.to,
      transaction_type: type,
      payment_method: mode,
      payment_account_id: accountId || undefined,
    }
  }, [preset, from, to, customerId, type, mode, accountId, today])

  const rows = useMemo(() => applyQuery(txns ?? [], query), [txns, query])
  const totals = useMemo(() => summarize(rows), [rows])
  const nameOf = (id: string) => customers?.find((c) => c.id === id)?.name ?? '—'
  const accountName = (id?: string) => accounts?.find((a) => a.id === id)?.name ?? ''

  function clearAll() {
    setPreset('all')
    setCustomerId('')
    setType('all')
    setMode('all')
    setAccountId('')
  }

  const modeLabel = (m?: PayMode) =>
    m === 'cash' ? t('cash') : m === 'upi' ? t('upi') : m === 'bank' ? t('bank') : m ? t('other') : ''

  const typeLabel = (tt: TxnType) =>
    tt === 'purchase'
      ? t('purchase')
      : tt === 'payment'
        ? t('payment')
        : tt === 'opening_balance'
          ? t('openingBalance')
          : t('adjustment')

  return (
    <>
      <div className="topbar">
        <h1>{t('transactions')}</h1>
        <div className="spacer" />
        <VoiceButton />
      </div>

      <div className="page">
        <div className="card">
          <div className="chips">
            {(['all', 'today', 'yesterday', 'week', 'month', 'custom'] as DatePreset[]).map((p) => (
              <button key={p} className="chip" aria-pressed={preset === p} onClick={() => setPreset(p)}>
                {p === 'all'
                  ? t('allDates')
                  : p === 'today'
                    ? t('today')
                    : p === 'yesterday'
                      ? t('yesterday')
                      : p === 'week'
                        ? t('thisWeek')
                        : p === 'month'
                          ? t('thisMonth')
                          : t('pickDate')}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="grid2" style={{ marginTop: 12 }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="from">{t('from')}</label>
                <input id="from" className="input" type="date" max={today} value={from} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="to">{t('to')}</label>
                <input id="to" className="input" type="date" max={today} value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
            </div>
          )}

          <div className="chips" style={{ marginTop: 12 }}>
            {(['all', 'purchase', 'payment'] as Array<TxnType | 'all'>).map((tt) => (
              <button key={tt} className="chip" aria-pressed={type === tt} onClick={() => setType(tt)}>
                {tt === 'all' ? t('allTypes') : tt === 'purchase' ? t('filterPurchases') : t('filterPayments')}
              </button>
            ))}
          </div>

          <div className="field" style={{ marginTop: 12, marginBottom: 0 }}>
            <label htmlFor="cust">{t('customers')}</label>
            <select id="cust" className="select" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">{t('allCustomers')}</option>
              {(customers ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid2" style={{ marginTop: 12 }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="mode">{t('paymentMode')}</label>
              <select id="mode" className="select" value={mode} onChange={(e) => setMode(e.target.value as PayMode | 'all')}>
                <option value="all">{t('allModes')}</option>
                <option value="cash">{t('cash')}</option>
                <option value="upi">{t('upi')}</option>
                <option value="bank">{t('bank')}</option>
                <option value="other">{t('other')}</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="acct">{t('paymentAccounts')}</label>
              <select id="acct" className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">{t('allAccounts')}</option>
                {(accounts ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!isEmptyQuery(query) && (
            <button className="btn block" style={{ marginTop: 14 }} onClick={clearAll}>
              ✕ {t('clearFilters')}
            </button>
          )}
        </div>

        <div className="card">
          <div className="between">
            <span className="label">{t('results')}</span>
            <b>{totals.count}</b>
          </div>
          <div className="grid2" style={{ marginTop: 10 }}>
            <div>
              <div className="label">{t('totalPayments')}</div>
              <div className="mid-money paid">{money(totals.payments)}</div>
            </div>
            <div>
              <div className="label">{t('totalPurchases')}</div>
              <div className="mid-money due">{money(totals.purchases)}</div>
            </div>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="empty">{t('noResults')}</div>
        ) : (
          <div className="card tight">
            <div className="list">
              {rows.map((txn) => (
                <button key={txn.id} className="entry" onClick={() => nav(`/c/${txn.customerId}/t/${txn.id}`)}>
                  <span className="icon">{ICONS[txn.type]}</span>
                  <span className="grow">
                    <span className="title">{nameOf(txn.customerId)}</span>
                    <div className="sub">
                      {shortDate(txn.transactionDate, lang)} · {typeLabel(txn.type)}
                      {txn.description ? ` · ${txn.description}` : ''}
                    </div>
                    {txn.type === 'payment' && (
                      <div className="sub">
                        {[modeLabel(txn.paymentMode), txn.paymentMode !== 'cash' ? accountName(txn.paymentAccountId) : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                  </span>
                  <span className="amt">
                    <span className={txn.type === 'payment' ? 'paid' : 'due'}>
                      {txn.type === 'payment' ? '−' : '+'}
                      {money(txn.amount)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  )
}
