import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { TopBar } from '../components/TopBar'
import { useToast } from '../components/Toast'
import { audit, db, newId, type PaymentAccount } from '../lib/db'
import { exportCsv } from '../lib/csv'
import { useI18n } from '../i18n'
import type { Lang } from '../i18n/strings'

const APP_VERSION = '0.1.0'

function useSetting(key: string): [string, (v: string) => void] {
  const stored = useLiveQuery(async () => (await db.settings.get(key))?.value ?? '', [key])
  const [value, setValue] = useState('')
  useEffect(() => {
    if (stored !== undefined) setValue(stored)
  }, [stored])
  return [
    value,
    (v: string) => {
      setValue(v)
      void db.settings.put({ key, value: v })
    },
  ]
}

export function Settings() {
  const { t, lang, setLang } = useI18n()
  const toast = useToast()
  const [storeName, setStoreName] = useSetting('storeName')
  const [storePhone, setStorePhone] = useSetting('storePhone')
  const [newAccount, setNewAccount] = useState('')
  const [newType, setNewType] = useState<PaymentAccount['type']>('bank')

  const accounts = useLiveQuery(
    async () => (await db.paymentAccounts.toArray()).sort((a, b) => a.sortOrder - b.sortOrder),
    [],
  )

  async function addAccount() {
    const name = newAccount.trim()
    if (!name) return
    const account: PaymentAccount = {
      id: newId(),
      name,
      type: newType,
      isActive: 1,
      sortOrder: (accounts?.length ?? 0) + 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      syncStatus: 'pending',
    }
    await db.paymentAccounts.add(account)
    await audit('payment_account', account.id, 'create', undefined, account)
    setNewAccount('')
    toast(t('saved'))
  }

  async function toggleAccount(a: PaymentAccount) {
    await db.paymentAccounts.update(a.id, {
      isActive: a.isActive ? 0 : 1,
      updatedAt: Date.now(),
      syncStatus: 'pending',
    })
  }

  return (
    <>
      <TopBar title={t('settings')} />
      <div className="page">
        <div className="card">
          <div className="label" style={{ marginBottom: 8 }}>
            {t('language')}
          </div>
          <div className="chips">
            {(['hi', 'en'] as Lang[]).map((l) => (
              <button key={l} className="chip" aria-pressed={lang === l} onClick={() => setLang(l)}>
                {l === 'hi' ? 'हिंदी' : 'English'}
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="field">
            <label htmlFor="store">{t('storeName')}</label>
            <input
              id="store"
              className="input"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="storephone">{t('storePhone')}</label>
            <input
              id="storephone"
              className="input"
              type="tel"
              inputMode="numeric"
              value={storePhone}
              onChange={(e) => setStorePhone(e.target.value)}
            />
          </div>
        </div>

        <div className="section-title">{t('paymentAccounts')}</div>
        <div className="card tight">
          <div className="list">
            {(accounts ?? []).map((a) => (
              <div key={a.id} className="list-item">
                <span className="grow">
                  <span className="name">{a.name}</span>
                  <div className="muted">{t(a.type === 'bank' ? 'bank' : a.type)}</div>
                </span>
                <button className="chip" aria-pressed={!!a.isActive} onClick={() => void toggleAccount(a)}>
                  {a.isActive ? '✓' : '—'}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="field">
            <label htmlFor="accname">{t('accountName')}</label>
            <input
              id="accname"
              className="input"
              value={newAccount}
              onChange={(e) => setNewAccount(e.target.value)}
              placeholder="HDFC Current"
            />
          </div>
          <div className="field">
            <label htmlFor="acctype">{t('accountType')}</label>
            <select
              id="acctype"
              className="select"
              value={newType}
              onChange={(e) => setNewType(e.target.value as PaymentAccount['type'])}
            >
              <option value="bank">{t('bank')}</option>
              <option value="upi">{t('upi')}</option>
              <option value="cash">{t('cash')}</option>
              <option value="other">{t('other')}</option>
            </select>
          </div>
          <button className="btn block" onClick={() => void addAccount()}>
            + {t('addAccount')}
          </button>
        </div>

        <div className="section-title">{t('backup')}</div>
        <div className="card tight">
          <Link className="list-item" to="/backup">
            <span className="grow">
              <span className="name">☁️ {t('backup')}</span>
              <div className="muted">{t('backupSub')}</div>
            </span>
            <span className="muted">›</span>
          </Link>
        </div>

        <div className="section-title">{t('data')}</div>
        <div className="card">
          <div className="muted" style={{ marginBottom: 10 }}>
            ☁️ {t('savedOffline')} · {t('exportHint')}
          </div>
          <button className="btn block" onClick={() => void exportCsv()}>
            ⬇ {t('exportCsv')}
          </button>
        </div>

        <div className="muted" style={{ textAlign: 'center' }}>
          {t('appName')} · {t('version')} {APP_VERSION}
        </div>
      </div>
    </>
  )
}
