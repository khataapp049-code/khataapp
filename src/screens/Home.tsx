import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { money, todayISO } from '../lib/format'
import { useCustomersWithBalance, matchesQuery } from '../lib/hooks'
import { useI18n } from '../i18n'
import { CustomerRow } from './Customers'
import { VoiceButton } from '../components/VoiceButton'

function greetingKey(): 'greetingMorning' | 'greetingAfternoon' | 'greetingEvening' {
  const h = new Date().getHours()
  if (h < 12) return 'greetingMorning'
  if (h < 17) return 'greetingAfternoon'
  return 'greetingEvening'
}

export function Home() {
  const { t } = useI18n()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const customers = useCustomersWithBalance()
  const today = todayISO()

  const todayStats = useLiveQuery(async () => {
    const txns = await db.transactions.where('transactionDate').equals(today).toArray()
    const live = txns.filter((x) => !x.deletedAt)
    const collected = live
      .filter((x) => x.type === 'payment')
      .reduce((s, x) => s + Math.abs(x.amount), 0)
    const credit = live
      .filter((x) => x.type === 'purchase')
      .reduce((s, x) => s + Math.abs(x.amount), 0)
    const startOfDay = new Date()
    startOfDay.setHours(0, 0, 0, 0)
    const newCustomers = (await db.customers.toArray()).filter(
      (c) => !c.deletedAt && c.createdAt >= startOfDay.getTime(),
    ).length
    return {
      collected,
      credit,
      payments: live.filter((x) => x.type === 'payment').length,
      purchases: live.filter((x) => x.type === 'purchase').length,
      newCustomers,
    }
  }, [today])

  const totalDue = useMemo(
    () => (customers ?? []).reduce((s, c) => s + Math.max(0, c.balance), 0),
    [customers],
  )

  const results = useMemo(() => {
    if (!q.trim() || !customers) return []
    return customers.filter((c) => matchesQuery(c, q)).slice(0, 12)
  }, [q, customers])

  const topBalances = useMemo(
    () =>
      (customers ?? [])
        .filter((c) => c.balance > 0)
        .sort((a, b) => b.balance - a.balance)
        .slice(0, 5),
    [customers],
  )

  return (
    <>
      <div className="topbar">
        <h1>{t('appName')}</h1>
        <div className="spacer" />
        <span className="muted">{t(greetingKey())}</span>
        <VoiceButton />
      </div>

      <div className="page">
        <input
          className="input"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`🔍  ${t('searchCustomers')}`}
          aria-label={t('searchCustomers')}
        />

        {q.trim() ? (
          <div className="card tight">
            {results.length === 0 ? (
              <div className="empty">{t('noMatch')}</div>
            ) : (
              <div className="list">
                {results.map((c) => (
                  <CustomerRow key={c.id} c={c} />
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="card">
              <div className="label">{t('totalOutstanding')}</div>
              <div className="big-money due">{money(totalDue)}</div>
            </div>

            <div className="grid2">
              <div className="card">
                <div className="label">{t('todayCollection')}</div>
                <div className="mid-money paid">{money(todayStats?.collected ?? 0)}</div>
              </div>
              <div className="card">
                <div className="label">{t('todayCredit')}</div>
                <div className="mid-money">{money(todayStats?.credit ?? 0)}</div>
              </div>
            </div>

            <Link className="btn primary block big" to="/customers/new">
              + {t('newCustomer')}
            </Link>

            {topBalances.length > 0 && (
              <>
                <div className="between">
                  <div className="section-title">{t('needsAttention')}</div>
                  <Link to="/customers" className="muted">
                    {t('seeAll')}
                  </Link>
                </div>
                <div className="card tight">
                  <div className="list">
                    {topBalances.map((c) => (
                      <CustomerRow key={c.id} c={c} />
                    ))}
                  </div>
                </div>
              </>
            )}

            {(customers?.length ?? 0) === 0 && (
              <div className="empty">
                <div>{t('noCustomers')}</div>
                <button className="btn primary" onClick={() => nav('/customers/new')}>
                  {t('addFirstCustomer')}
                </button>
              </div>
            )}

            {todayStats && (todayStats.payments || todayStats.purchases || todayStats.newCustomers) ? (
              <div className="card">
                <div className="section-title" style={{ margin: '0 0 8px' }}>
                  {t('todaysWork')}
                </div>
                <div className="muted">
                  {todayStats.payments} {t('paymentsReceived')} · {todayStats.purchases}{' '}
                  {t('purchasesAdded')} · {todayStats.newCustomers} {t('newCustomers')}
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </>
  )
}
