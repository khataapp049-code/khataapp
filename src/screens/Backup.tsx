import { useCallback, useEffect, useState } from 'react'
import { TopBar } from '../components/TopBar'
import { useToast } from '../components/Toast'
import { useI18n } from '../i18n'
import { configSource, getConfig, saveConfig } from '../lib/supabase'
import {
  currentUserEmail,
  lastSyncAt,
  pendingCount,
  resetWatermark,
  signIn,
  signOut,
  syncNow,
} from '../lib/sync'

function whenLabel(ts: number, never: string): string {
  if (!ts) return never
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function Backup() {
  const { t } = useI18n()
  const toast = useToast()
  const [source, setSource] = useState(configSource())
  const [url, setUrl] = useState(getConfig()?.url ?? '')
  const [key, setKey] = useState(getConfig()?.anonKey ?? '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [signedIn, setSignedIn] = useState<string | null>(null)
  const [pending, setPending] = useState(0)
  const [last, setLast] = useState(lastSyncAt())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    setPending(await pendingCount())
    setLast(lastSyncAt())
    setSignedIn(await currentUserEmail())
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  async function connect() {
    if (!url.trim() || !key.trim()) return
    saveConfig({ url: url.trim().replace(/\/$/, ''), anonKey: key.trim() })
    setSource(configSource())
    setError('')
    await refresh()
  }

  async function disconnect() {
    await signOut().catch(() => {})
    saveConfig(null)
    setSource(configSource())
    setSignedIn(null)
  }

  async function doSignIn() {
    setBusy(true)
    setError('')
    try {
      await signIn(email.trim(), password)
      setPassword('')
      await refresh()
      void runSync()
    } catch {
      setError(t('signInFailed'))
    } finally {
      setBusy(false)
    }
  }

  async function runSync(full = false) {
    setBusy(true)
    setError('')
    try {
      if (full) resetWatermark()
      const result = await syncNow()
      toast(t('syncOk', { pushed: result.pushed, pulled: result.pulled }))
      await refresh()
    } catch {
      setError(t('syncFailed'))
    } finally {
      setBusy(false)
    }
  }

  const connected = source !== 'none'

  return (
    <>
      <TopBar title={t('backup')} back />
      <div className="page">
        <div className="card">
          <div className="label">{t('backupSub')}</div>
          {!connected ? (
            <div className="muted" style={{ marginTop: 8 }}>
              {t('cloudOff')}
            </div>
          ) : (
            <>
              <div className="between" style={{ marginTop: 10 }}>
                <span className="muted">{t('lastBackup')}</span>
                <b>{whenLabel(last, t('never'))}</b>
              </div>
              <div className="muted" style={{ marginTop: 6 }}>
                {pending > 0 ? t('waiting', { count: pending }) : `✅ ${t('allBackedUp')}`}
              </div>
              {!navigator.onLine && <div className="warnbox" style={{ marginTop: 10 }}>{t('offlineNow')}</div>}
            </>
          )}
        </div>

        {!connected && (
          <div className="card">
            <div className="field">
              <label htmlFor="surl">{t('supabaseUrl')}</label>
              <input
                id="surl"
                className="input"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://xxxx.supabase.co"
                autoCapitalize="off"
                spellCheck={false}
              />
            </div>
            <div className="field">
              <label htmlFor="skey">{t('supabaseKey')}</label>
              <textarea
                id="skey"
                className="input"
                rows={3}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                autoCapitalize="off"
                spellCheck={false}
              />
            </div>
            <div className="muted" style={{ marginBottom: 12 }}>
              {t('connectHint')}
            </div>
            <button className="btn primary block" onClick={() => void connect()}>
              {t('connectCloud')}
            </button>
          </div>
        )}

        {connected && !signedIn && (
          <div className="card">
            <div className="field">
              <label htmlFor="mail">{t('email')}</label>
              <input
                id="mail"
                className="input"
                type="email"
                autoCapitalize="off"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="pass">{t('password')}</label>
              <input
                id="pass"
                className="input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <button className="btn primary block" disabled={busy} onClick={() => void doSignIn()}>
              {busy ? '…' : t('signIn')}
            </button>
          </div>
        )}

        {connected && signedIn && (
          <>
            <div className="card">
              <div className="between">
                <span className="muted">{t('signedInAs')}</span>
                <b>{signedIn}</b>
              </div>
            </div>
            <button className="btn primary block big" disabled={busy} onClick={() => void runSync()}>
              {busy ? t('syncing') : `☁️ ${t('syncNow')}`}
            </button>
            <div className="card">
              <div className="muted" style={{ marginBottom: 10 }}>
                {t('restoreHint')}
              </div>
              <button className="btn block" disabled={busy} onClick={() => void runSync(true)}>
                ⬇ {t('restore')}
              </button>
            </div>
          </>
        )}

        {error && <div className="error">{error}</div>}

        {connected && (
          <div className="card">
            {source === 'env' && <div className="muted">{t('configFromEnv')}</div>}
            {source === 'settings' && (
              <button className="btn danger block" onClick={() => void disconnect()}>
                {t('disconnect')}
              </button>
            )}
            {signedIn && source === 'env' && (
              <button
                className="btn block"
                style={{ marginTop: 10 }}
                onClick={() => void signOut().then(refresh)}
              >
                {t('signOut')}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  )
}
