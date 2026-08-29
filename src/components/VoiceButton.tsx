import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../lib/db'
import { balanceOf } from '../lib/ledger'
import { money, shortDate, todayISO } from '../lib/format'
import { parseVoice, type VoiceIntent } from '../lib/voiceParse'
import { isVoiceSupported, listen, type VoiceError, type VoiceSession } from '../lib/voice'
import { saveTransaction } from '../lib/writeTxn'
import { useI18n } from '../i18n'
import { useToast } from './Toast'
import { Sheet } from './Sheet'

type Stage = 'idle' | 'listening' | 'review' | 'error' | 'unsupported'

/**
 * Voice is an input mechanism, not a chatbot: it fills in a transaction or a search and then
 * stops. A recognised transaction is NEVER written until the shopkeeper taps confirm.
 */
export function VoiceButton() {
  const { t, lang } = useI18n()
  const nav = useNavigate()
  const toast = useToast()
  const session = useRef<VoiceSession | null>(null)

  const [stage, setStage] = useState<Stage>('idle')
  const [heard, setHeard] = useState('')
  const [intent, setIntent] = useState<VoiceIntent | null>(null)
  const [errorKind, setErrorKind] = useState<VoiceError | null>(null)
  const [projected, setProjected] = useState<number | null>(null)

  /**
   * Read the customer and account lists at the moment speech comes back, not at render time:
   * a listener captured at mount would hold a stale (or still-empty) list and silently
   * fail to match anyone.
   */
  async function voiceContext() {
    const [customers, accounts] = await Promise.all([
      db.customers.toArray(),
      db.paymentAccounts.toArray(),
    ])
    return {
      customers: customers.filter((c) => !c.deletedAt).map((c) => ({ id: c.id, name: c.name })),
      accounts: accounts
        .filter((a) => a.isActive)
        .map((a) => ({ id: a.id, name: a.name, type: a.type })),
      today: todayISO(),
    }
  }

  const stop = useCallback(() => {
    session.current?.stop()
    session.current = null
  }, [])

  useEffect(() => stop, [stop])

  async function interpret(text: string) {
    setHeard(text)
    const parsed = parseVoice(text, await voiceContext())
    setIntent(parsed)
    setStage('review')
    if (parsed.kind === 'add_payment' || parsed.kind === 'add_purchase') {
      const rows = (await db.transactions.where('customerId').equals(parsed.customerId).toArray()).filter(
        (x) => !x.deletedAt,
      )
      const delta = parsed.kind === 'add_payment' ? -parsed.amount : parsed.amount
      setProjected(balanceOf(rows) + delta)
    } else {
      setProjected(null)
    }
  }

  function start() {
    if (!isVoiceSupported()) {
      setStage('unsupported')
      return
    }
    setHeard('')
    setIntent(null)
    setErrorKind(null)
    setStage('listening')
    session.current = listen({
      lang,
      onPartial: setHeard,
      onFinal: (text) => void interpret(text),
      onError: (kind) => {
        setErrorKind(kind)
        setStage(kind === 'unsupported' ? 'unsupported' : 'error')
      },
    })
  }

  function close() {
    stop()
    setStage('idle')
    setIntent(null)
    setHeard('')
  }

  async function confirm() {
    if (!intent) return
    if (intent.kind === 'open_customer') {
      close()
      nav(`/c/${intent.customerId}`)
      return
    }
    if (intent.kind === 'search') {
      close()
      nav('/transactions', { state: { query: intent.query } })
      return
    }
    if (intent.kind === 'add_payment' || intent.kind === 'add_purchase') {
      await saveTransaction({
        customerId: intent.customerId,
        type: intent.kind === 'add_payment' ? 'payment' : 'purchase',
        amount: intent.amount,
        transactionDate: intent.date,
        description: intent.kind === 'add_purchase' ? intent.description : undefined,
        paymentMode: intent.kind === 'add_payment' ? intent.mode : undefined,
        paymentAccountId: intent.kind === 'add_payment' ? intent.accountId : undefined,
        notes: `🎤 ${intent.transcript}`,
      })
      const message =
        intent.kind === 'add_payment' ? t('savedPayment') : t('savedPurchase')
      toast(
        <>
          ✅ {message} · {t('newBalance')} {money(projected ?? 0)}
        </>,
      )
      const customerId = intent.customerId
      close()
      nav(`/c/${customerId}`)
    }
  }

  const errorText =
    errorKind === 'network'
      ? t('voiceNeedsNet')
      : errorKind === 'not-allowed'
        ? t('voiceUnsupported')
        : t('voiceNoMatch')

  const modeLabel = (m: string) =>
    m === 'cash' ? t('cash') : m === 'upi' ? t('upi') : m === 'bank' ? t('bank') : t('other')

  function renderDetected(i: VoiceIntent) {
    if (i.kind === 'open_customer') {
      return (
        <div>
          {t('openKhata')}: <b>{i.customerName}</b>
        </div>
      )
    }
    if (i.kind === 'search') {
      const bits: string[] = []
      if (i.customerName) bits.push(i.customerName)
      if (i.query.date_from)
        bits.push(
          i.query.date_from === i.query.date_to
            ? shortDate(i.query.date_from, lang)
            : `${shortDate(i.query.date_from, lang)} – ${shortDate(i.query.date_to ?? i.query.date_from, lang)}`,
        )
      if (i.query.transaction_type === 'payment') bits.push(t('payment'))
      if (i.query.transaction_type === 'purchase') bits.push(t('purchase'))
      if (i.query.payment_method) bits.push(modeLabel(i.query.payment_method))
      if (i.accountName) bits.push(i.accountName)
      return (
        <div>
          {t('transactions')}: <b>{bits.join(' · ')}</b>
        </div>
      )
    }
    if (i.kind === 'add_payment') {
      return (
        <>
          <div>
            {t('customers')}: <b>{i.customerName}</b>
          </div>
          <div>
            {t('payment')}: <b>{money(i.amount)}</b>
          </div>
          <div>
            {t('paymentMode')}: <b>{[modeLabel(i.mode), i.mode !== 'cash' ? i.accountName : ''].filter(Boolean).join(' · ')}</b>
          </div>
          <div>
            {t('date')}: <b>{shortDate(i.date, lang)}</b>
          </div>
        </>
      )
    }
    if (i.kind === 'add_purchase') {
      return (
        <>
          <div>
            {t('customers')}: <b>{i.customerName}</b>
          </div>
          <div>
            {t('purchase')}: <b>{money(i.amount)}</b>
          </div>
          {i.description && (
            <div>
              {t('item')}: <b>{i.description}</b>
            </div>
          )}
          <div>
            {t('date')}: <b>{shortDate(i.date, lang)}</b>
          </div>
        </>
      )
    }
    const reason =
      i.reason === 'no_customer'
        ? t('voiceNoCustomer')
        : i.reason === 'no_amount'
          ? t('voiceNoAmount')
          : t('voiceNoMatch')
    return <div className="warnbox">{reason}</div>
  }

  const confirmable =
    intent &&
    (intent.kind === 'add_payment' ||
      intent.kind === 'add_purchase' ||
      intent.kind === 'search' ||
      intent.kind === 'open_customer')

  const confirmLabel =
    intent?.kind === 'add_payment'
      ? `✓ ${t('newPayment')}`
      : intent?.kind === 'add_purchase'
        ? `✓ ${t('newPurchase')}`
        : intent?.kind === 'open_customer'
          ? `✓ ${t('openKhata')}`
          : `✓ ${t('showResults')}`

  return (
    <>
      <button className="iconbtn" aria-label={t('voice')} onClick={start}>
        🎤
      </button>

      {stage === 'unsupported' && (
        <Sheet
          title={t('voice')}
          onClose={close}
          actions={
            <button className="btn primary" onClick={close}>
              {t('cancel')}
            </button>
          }
        >
          <div className="warnbox">{t('voiceUnsupported')}</div>
        </Sheet>
      )}

      {stage === 'listening' && (
        <Sheet
          title={`🎤 ${t('listening')}`}
          onClose={close}
          actions={
            <button className="btn" onClick={close}>
              ✕ {t('cancel')}
            </button>
          }
        >
          <div className="mid-money" style={{ minHeight: 40 }}>
            {heard || <span className="muted">{t('speakNow')}</span>}
          </div>
          <div className="muted">{t('voiceExamples')}</div>
        </Sheet>
      )}

      {stage === 'error' && (
        <Sheet
          title={t('voice')}
          onClose={close}
          actions={
            <>
              <button className="btn" onClick={close}>
                {t('cancel')}
              </button>
              <button className="btn primary" onClick={start}>
                {t('voiceRetry')}
              </button>
            </>
          }
        >
          <div className="warnbox">{errorText}</div>
        </Sheet>
      )}

      {stage === 'review' && intent && (
        <Sheet
          title={t('detected')}
          onClose={close}
          actions={
            <>
              <button className="btn" onClick={close}>
                ✕ {t('cancel')}
              </button>
              {intent.kind === 'unknown' ? (
                <button className="btn primary" onClick={start}>
                  {t('voiceRetry')}
                </button>
              ) : (
                <button className="btn primary" onClick={() => void confirm()}>
                  {confirmLabel}
                </button>
              )}
            </>
          }
        >
          <div className="muted">
            {t('youSaid')}: “{heard}”
          </div>
          {renderDetected(intent)}
          {projected !== null && confirmable && (
            <div>
              {t('newBalance')}: <b>{money(projected)}</b>
            </div>
          )}
        </Sheet>
      )}
    </>
  )
}
