import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { money } from '../lib/format'
import { useCustomersWithBalance, matchesQuery, type CustomerWithBalance } from '../lib/hooks'
import { useI18n } from '../i18n'

type Sort = 'recent' | 'balance' | 'name'

export function CustomerRow({ c }: { c: CustomerWithBalance }) {
  const { t } = useI18n()
  const cleared = c.balance <= 0
  const dot = cleared ? 'clear' : c.balance >= 10000 ? 'high' : 'small'
  return (
    <Link className="list-item" to={`/c/${c.id}`}>
      <span className={`dot ${dot}`} />
      <span className="grow">
        <span className="name">{c.name}</span>
        {c.village ? <div className="muted">{c.village}</div> : null}
      </span>
      {c.balance < 0 ? (
        <span className="paid" style={{ fontWeight: 700 }}>
          {money(c.balance)} {t('advance')}
        </span>
      ) : c.balance === 0 ? (
        <span className="pill clear">{t('accountClear')}</span>
      ) : (
        <span className="due" style={{ fontWeight: 700 }}>
          {money(c.balance)}
        </span>
      )}
    </Link>
  )
}

export function Customers() {
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const customers = useCustomersWithBalance()

  const shown = useMemo(() => {
    const list = (customers ?? []).filter((c) => matchesQuery(c, q))
    const by: Record<Sort, (a: CustomerWithBalance, b: CustomerWithBalance) => number> = {
      recent: (a, b) => b.lastActivity - a.lastActivity,
      balance: (a, b) => b.balance - a.balance,
      name: (a, b) => a.name.localeCompare(b.name),
    }
    return list.sort(by[sort])
  }, [customers, q, sort])

  return (
    <>
      <div className="topbar">
        <h1>{t('customers')}</h1>
        <div className="spacer" />
        <Link className="btn primary" to="/customers/new" style={{ minHeight: 44 }}>
          + {t('newCustomer')}
        </Link>
      </div>

      <div className="page">
        <input
          className="input"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`🔍  ${t('searchHint')}`}
          aria-label={t('searchCustomers')}
        />

        <div className="chips">
          {(['recent', 'balance', 'name'] as Sort[]).map((s) => (
            <button
              key={s}
              className="chip"
              aria-pressed={sort === s}
              onClick={() => setSort(s)}
            >
              {t(s === 'recent' ? 'sortRecent' : s === 'balance' ? 'sortBalance' : 'sortName')}
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <div className="empty">
            <div>{q ? t('noMatch') : t('noCustomers')}</div>
            {!q && (
              <Link className="btn primary" to="/customers/new">
                {t('addFirstCustomer')}
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="section-title">
              {shown.length} {t('customerCount')}
            </div>
            <div className="card tight">
              <div className="list">
                {shown.map((c) => (
                  <CustomerRow key={c.id} c={c} />
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  )
}
