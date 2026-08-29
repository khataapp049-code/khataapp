import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { TopBar } from '../components/TopBar'
import { Sheet } from '../components/Sheet'
import { useToast } from '../components/Toast'
import { audit, db, type PayMode, type Txn } from '../lib/db'
import { saveTransaction } from '../lib/writeTxn'
import { money, todayISO } from '../lib/format'
import { balanceOf, signedAmount } from '../lib/ledger'
import { usePaymentAccounts, useCustomer, useTransactions } from '../lib/hooks'
import { useI18n } from '../i18n'

const MODES: PayMode[] = ['cash', 'upi', 'bank', 'other']

export function TransactionForm({ kind }: { kind: 'purchase' | 'payment' | 'edit' }) {
  const { id, txnId } = useParams()
  const { t } = useI18n()
  const nav = useNavigate()
  const toast = useToast()
  const customer = useCustomer(id)
  const txns = useTransactions(id)
  const accounts = usePaymentAccounts()

  const original = useMemo(() => txns?.find((x) => x.id === txnId), [txns, txnId])
  const type: Txn['type'] = kind === 'edit' ? (original?.type ?? 'purchase') : kind
  const isPayment = type === 'payment'

  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState(todayISO())
  const [mode, setMode] = useState<PayMode>('cash')
  const [accountId, setAccountId] = useState<string | undefined>()
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (kind === 'edit' && original && !loaded) {
      setAmount(String(Math.abs(original.amount)))
      setDescription(original.description ?? '')
      setDate(original.transactionDate)
      setMode(original.paymentMode ?? 'cash')
      setAccountId(original.paymentAccountId)
      setNotes(original.notes ?? '')
      setLoaded(true)
    }
  }, [kind, original, loaded])

  // Default the account picker to the first non-cash account once accounts load.
  useEffect(() => {
    if (!accountId && accounts?.length && mode !== 'cash') {
      setAccountId(accounts.find((a) => a.type !== 'cash')?.id ?? accounts[0].id)
    }
  }, [accounts, mode, accountId])

  const value = Number(amount || 0)
  const currentBalance = balanceOf(txns ?? [])
  const balanceWithoutThis =
    kind === 'edit' && original ? currentBalance - signedAmount(original) : currentBalance
  const projected =
    balanceWithoutThis + (isPayment ? -value : type === 'adjustment' ? value : value)
  const overpaying = isPayment && value > balanceWithoutThis && balanceWithoutThis >= 0
  const dirty = amount !== '' || description !== '' || notes !== ''

  const title =
    kind === 'edit' ? t('editTransaction') : isPayment ? t('newPayment') : t('newPurchase')

  function review() {
    if (!(value > 0)) return setError(t('enterAmount'))
    if (date > todayISO()) return setError(t('noFutureDate'))
    setError('')
    setConfirming(true)
  }

  async function commit() {
    if (!customer) return
    const now = Date.now()
    if (kind === 'edit' && original) {
      const updated: Txn = {
        ...original,
        amount: value,
        description: description.trim() || undefined,
        transactionDate: date,
        paymentMode: isPayment ? mode : undefined,
        paymentAccountId: isPayment ? pickedAccount() : undefined,
        notes: notes.trim() || undefined,
        updatedAt: now,
        syncStatus: 'pending',
      }
      await db.transactions.put(updated)
      await audit('transaction', original.id, 'update', original, updated)
    } else {
      await saveTransaction({
        customerId: customer.id,
        type,
        amount: value,
        description,
        transactionDate: date,
        paymentMode: mode,
        paymentAccountId: pickedAccount(),
        notes,
      })
    }
    toast(
      <>
        ✅ {kind === 'edit' ? t('saved') : isPayment ? t('savedPayment') : t('savedPurchase')} ·{' '}
        {t('newBalance')} {money(projected)}
      </>,
    )
    nav(`/c/${customer.id}`, { replace: true })
  }

  function pickedAccount(): string | undefined {
    if (mode === 'cash') return accounts?.find((a) => a.type === 'cash')?.id
    return accountId
  }

  async function remove() {
    if (!original || !customer) return
    const now = Date.now()
    await db.transactions.update(original.id, { deletedAt: now, updatedAt: now, syncStatus: 'pending' })
    await audit('transaction', original.id, 'delete', original, undefined)
    toast(t('deleted'))
    nav(`/c/${customer.id}`, { replace: true })
  }

  const goBack = () => nav(`/c/${id}`)

  return (
    <>
      <TopBar
        title={title}
        back
        onBack={() => (dirty && kind !== 'edit' ? setLeaving(true) : goBack())}
        right={<span className="muted">{customer?.name}</span>}
      />

      <div className="page">
        <div className="card">
          <div className="field">
            <label htmlFor="amount">{t('amount')}</label>
            <input
              id="amount"
              className="input amount-input"
              inputMode="numeric"
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="0"
            />
            {value > 0 && (
              <div className="muted">
                {t('newBalance')}: <b>{money(projected)}</b>
                {projected < 0 ? ` (${t('advance')})` : ''}
              </div>
            )}
          </div>

          {!isPayment && type !== 'opening_balance' && (
            <div className="field">
              <label htmlFor="desc">
                {t('item')} <span className="muted">({t('optional')})</span>
              </label>
              <input
                id="desc"
                className="input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('itemHint')}
              />
            </div>
          )}

          {isPayment && (
            <>
              <div className="field">
                <label>{t('paymentMode')}</label>
                <div className="chips">
                  {MODES.map((m) => (
                    <button
                      key={m}
                      className="chip"
                      aria-pressed={mode === m}
                      onClick={() => setMode(m)}
                    >
                      {t(m === 'bank' ? 'bank' : m)}
                    </button>
                  ))}
                </div>
              </div>
              {mode !== 'cash' && (
                <div className="field">
                  <label htmlFor="acc">{t('whichAccount')}</label>
                  <select
                    id="acc"
                    className="select"
                    value={accountId ?? ''}
                    onChange={(e) => setAccountId(e.target.value)}
                  >
                    {(accounts ?? []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          <div className="field">
            <label htmlFor="date">{t('date')}</label>
            <input
              id="date"
              className="input"
              type="date"
              max={todayISO()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="notes">
              {t('notes')} <span className="muted">({t('optional')})</span>
            </label>
            <input id="notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

        {error && <div className="error">{error}</div>}

        <button className="btn primary block big" onClick={review}>
          {kind === 'edit' ? t('save') : isPayment ? t('newPayment') : t('newPurchase')}
        </button>

        {kind === 'edit' && (
          <button className="btn danger block" onClick={() => setConfirmDelete(true)}>
            {t('delete')}
          </button>
        )}
      </div>

      {confirming && (
        <Sheet
          title={
            kind === 'edit'
              ? t('confirmSave')
              : isPayment
                ? t('confirmPayment', { amount: money(value) })
                : t('confirmPurchase', { amount: money(value) })
          }
          onClose={() => setConfirming(false)}
          actions={
            <>
              <button className="btn" onClick={() => setConfirming(false)}>
                {t('cancel')}
              </button>
              <button className="btn primary" onClick={() => void commit()}>
                {overpaying ? t('continueAnyway') : t('save')}
              </button>
            </>
          }
        >
          <div className="muted">
            {isPayment
              ? [
                  t(mode === 'bank' ? 'bank' : mode),
                  mode !== 'cash' ? accounts?.find((a) => a.id === accountId)?.name : null,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : description.trim() || t('purchase')}
          </div>
          <div>
            {t('newBalance')}: <b>{money(projected)}</b>
          </div>
          {overpaying && (
            <div className="warnbox">
              ⚠️ {t('overpayWarning')} {t('overpayDetail', { amount: money(projected) })}
            </div>
          )}
        </Sheet>
      )}

      {confirmDelete && (
        <Sheet
          title={t('confirmDelete')}
          onClose={() => setConfirmDelete(false)}
          actions={
            <>
              <button className="btn" onClick={() => setConfirmDelete(false)}>
                {t('cancel')}
              </button>
              <button className="btn danger" onClick={() => void remove()}>
                {t('delete')}
              </button>
            </>
          }
        >
          <div className="muted">{t('cannotUndo')}</div>
        </Sheet>
      )}

      {leaving && (
        <Sheet
          title={t('unsavedTitle')}
          onClose={() => setLeaving(false)}
          actions={
            <>
              <button className="btn" onClick={() => setLeaving(false)}>
                {t('stay')}
              </button>
              <button className="btn danger" onClick={goBack}>
                {t('leave')}
              </button>
            </>
          }
        />
      )}
    </>
  )
}
