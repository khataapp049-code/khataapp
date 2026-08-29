import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { TopBar } from '../components/TopBar'
import { money, shortDate, signedMoney } from '../lib/format'
import { runningBalances } from '../lib/ledger'
import { usePaymentAccounts, useCustomer, useTransactions } from '../lib/hooks'
import { useI18n } from '../i18n'
import type { Txn } from '../lib/db'

type Filter = 'all' | 'purchase' | 'payment'

const ICONS: Record<Txn['type'], string> = {
  purchase: '📦',
  payment: '💰',
  opening_balance: '📖',
  adjustment: '⚙️',
}

export function Khata() {
  const { id } = useParams()
  const { t, lang } = useI18n()
  const nav = useNavigate()
  const customer = useCustomer(id)
  const txns = useTransactions(id)
  const accounts = usePaymentAccounts()
  const [filter, setFilter] = useState<Filter>('all')

  const rows = useMemo(() => runningBalances(txns ?? []).reverse(), [txns])
  const balance = rows.length ? rows[0].balanceAfter : 0
  const shown = rows.filter((r) => filter === 'all' || r.txn.type === filter)

  const accountName = (accountId?: string) =>
    accounts?.find((a) => a.id === accountId)?.name ?? ''

  if (customer === null) return <div className="page">—</div>
  if (!customer) return <div className="page muted">…</div>

  const label = (txn: Txn) => {
    if (txn.type === 'purchase') return txn.description?.trim() || t('purchase')
    if (txn.type === 'payment') return t('payment')
    if (txn.type === 'opening_balance') return t('openingBalance')
    return txn.description?.trim() || t('adjustment')
  }

  const sub = (txn: Txn) => {
    const bits: string[] = []
    if (txn.type === 'payment') {
      const mode =
        txn.paymentMode === 'cash'
          ? t('cash')
          : txn.paymentMode === 'upi'
            ? t('upi')
            : txn.paymentMode === 'bank'
              ? t('bank')
              : txn.paymentMode
                ? t('other')
                : ''
      const acc = txn.paymentMode === 'cash' ? '' : accountName(txn.paymentAccountId)
      bits.push([mode, acc].filter(Boolean).join(' · '))
    }
    if (txn.notes?.trim()) bits.push(txn.notes.trim())
    return bits.filter(Boolean).join(' · ')
  }

  return (
    <>
      <TopBar
        title={customer.name}
        back
        onBack={() => nav('/customers')}
        right={
          <Link className="iconbtn" to={`/c/${customer.id}/edit`} aria-label={t('editCustomer')}>
            ✏️
          </Link>
        }
      />

      <div className="page">
        <div className="card">
          {customer.phone && (
            <a className="muted" href={`tel:${customer.phone}`}>
              📞 {customer.phone}
            </a>
          )}
          <div className="label" style={{ marginTop: 10 }}>
            {balance < 0 ? t('advance') : t('balanceDue')}
          </div>
          <div className={`big-money ${balance > 0 ? 'due' : 'paid'}`}>{money(balance)}</div>
          {balance === 0 && <div className="pill clear">🟢 {t('accountClear')}</div>}
          {customer.village || customer.notes ? (
            <div className="muted" style={{ marginTop: 10 }}>
              {[customer.village, customer.notes].filter(Boolean).join(' · ')}
            </div>
          ) : null}
        </div>

        <div className="grid2">
          <Link className="btn buy big" to={`/c/${customer.id}/purchase`}>
            + {t('addPurchase')}
          </Link>
          <Link className="btn pay big" to={`/c/${customer.id}/payment`}>
            ₹ {t('addPayment')}
          </Link>
        </div>

        <div className="between">
          <div className="section-title">{t('khata')}</div>
          <div className="chips">
            {(['all', 'purchase', 'payment'] as Filter[]).map((f) => (
              <button key={f} className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {t(f === 'all' ? 'filterAll' : f === 'purchase' ? 'filterPurchases' : 'filterPayments')}
              </button>
            ))}
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="empty">
            <div>{rows.length === 0 ? t('noTransactions') : t('noMatch')}</div>
            {rows.length === 0 && (
              <Link className="btn primary" to={`/c/${customer.id}/purchase`}>
                + {t('newPurchase')}
              </Link>
            )}
          </div>
        ) : (
          <div className="card tight">
            <div className="list">
              {shown.map(({ txn, balanceAfter }) => (
                <button
                  key={txn.id}
                  className="entry"
                  onClick={() => nav(`/c/${customer.id}/t/${txn.id}`)}
                >
                  <span className="icon">{ICONS[txn.type]}</span>
                  <span className="grow">
                    <span className="title">{label(txn)}</span>
                    <div className="sub">
                      {shortDate(txn.transactionDate, lang)}
                      {sub(txn) ? ` · ${sub(txn)}` : ''}
                    </div>
                  </span>
                  <span className="amt">
                    <span className={txn.type === 'payment' ? 'paid' : 'due'}>
                      {txn.type === 'payment' ? '−' : '+'}
                      {money(txn.amount)}
                    </span>
                    <div className="sub">
                      {t('balanceLabel')} {signedMoney(balanceAfter)}
                    </div>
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
