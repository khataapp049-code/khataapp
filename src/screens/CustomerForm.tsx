import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { TopBar } from '../components/TopBar'
import { Sheet } from '../components/Sheet'
import { useToast } from '../components/Toast'
import { audit, db, getDeviceId, newId, type Customer } from '../lib/db'
import { digits, todayISO } from '../lib/format'
import { useCustomer } from '../lib/hooks'
import { useI18n } from '../i18n'

export function CustomerForm() {
  const { id } = useParams()
  const editing = Boolean(id)
  const existing = useCustomer(id)
  const { t } = useI18n()
  const nav = useNavigate()
  const toast = useToast()

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [village, setVillage] = useState('')
  const [notes, setNotes] = useState('')
  const [hasOld, setHasOld] = useState(false)
  const [oldAmount, setOldAmount] = useState('')
  const [oldDate, setOldDate] = useState(todayISO())
  const [error, setError] = useState('')
  const [dup, setDup] = useState<Customer | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (existing) {
      setName(existing.name)
      setPhone(existing.phone)
      setVillage(existing.village ?? '')
      setNotes(existing.notes ?? '')
    }
  }, [existing])

  async function save(skipDupCheck = false) {
    const trimmed = name.trim()
    if (!trimmed) return setError(t('enterName'))
    const d = digits(phone)
    if (d.length !== 10) return setError(t('enterMobile'))
    if (hasOld && oldDate > todayISO()) return setError(t('noFutureDate'))
    setError('')

    if (!skipDupCheck) {
      const clash = (await db.customers.toArray()).find(
        (c) => !c.deletedAt && c.id !== id && digits(c.phone) === d,
      )
      if (clash) return setDup(clash)
    }

    const now = Date.now()
    if (editing && existing) {
      const updated = { ...existing, name: trimmed, phone: d, village, notes, updatedAt: now, syncStatus: 'pending' as const }
      await db.customers.put(updated)
      await audit('customer', existing.id, 'update', existing, updated)
      toast(t('saved'))
      nav(`/c/${existing.id}`, { replace: true })
      return
    }

    const customer: Customer = {
      id: newId(),
      name: trimmed,
      phone: d,
      village: village.trim() || undefined,
      notes: notes.trim() || undefined,
      createdAt: now,
      updatedAt: now,
      syncStatus: 'pending',
    }
    await db.customers.add(customer)
    await audit('customer', customer.id, 'create', undefined, customer)

    const opening = Number(oldAmount)
    if (hasOld && opening > 0) {
      const txn = {
        id: newId(),
        customerId: customer.id,
        type: 'opening_balance' as const,
        amount: opening,
        transactionDate: oldDate,
        createdAt: now,
        updatedAt: now,
        deviceId: getDeviceId(),
        syncStatus: 'pending' as const,
      }
      await db.transactions.add(txn)
      await audit('transaction', txn.id, 'create', undefined, txn)
    }
    toast(t('saved'))
    nav(`/c/${customer.id}`, { replace: true })
  }

  async function removeCustomer() {
    if (!existing) return
    const now = Date.now()
    await db.customers.update(existing.id, { deletedAt: now, updatedAt: now, syncStatus: 'pending' })
    const txns = await db.transactions.where('customerId').equals(existing.id).toArray()
    await Promise.all(
      txns.map((x) => db.transactions.update(x.id, { deletedAt: now, updatedAt: now, syncStatus: 'pending' as const })),
    )
    await audit('customer', existing.id, 'delete', existing, undefined)
    toast(t('deleted'))
    nav('/customers', { replace: true })
  }

  return (
    <>
      <TopBar title={editing ? t('editCustomer') : t('addCustomer')} back />
      <div className="page">
        <div className="card">
          <div className="field">
            <label htmlFor="name">{t('name')}</label>
            <input
              id="name"
              className="input"
              value={name}
              autoFocus={!editing}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ramesh Kumar"
            />
          </div>
          <div className="field">
            <label htmlFor="phone">{t('mobile')}</label>
            <input
              id="phone"
              className="input"
              type="tel"
              inputMode="numeric"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="98XXXXXXXX"
            />
          </div>
          <div className="field">
            <label htmlFor="village">
              {t('village')} <span className="muted">({t('optional')})</span>
            </label>
            <input id="village" className="input" value={village} onChange={(e) => setVillage(e.target.value)} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="notes">
              {t('notes')} <span className="muted">({t('optional')})</span>
            </label>
            <textarea
              id="notes"
              className="input"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        {!editing && (
          <div className="card">
            <div className="label" style={{ marginBottom: 8 }}>
              {t('hasOldBalance')}
            </div>
            <div className="chips">
              <button className="chip" aria-pressed={!hasOld} onClick={() => setHasOld(false)}>
                {t('no')}
              </button>
              <button className="chip" aria-pressed={hasOld} onClick={() => setHasOld(true)}>
                {t('yes')}
              </button>
            </div>
            {hasOld && (
              <div style={{ marginTop: 14 }}>
                <div className="field">
                  <label htmlFor="old">{t('oldBalance')}</label>
                  <input
                    id="old"
                    className="input amount-input"
                    inputMode="numeric"
                    value={oldAmount}
                    onChange={(e) => setOldAmount(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="0"
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="olddate">{t('oldBalanceDate')}</label>
                  <input
                    id="olddate"
                    className="input"
                    type="date"
                    max={todayISO()}
                    value={oldDate}
                    onChange={(e) => setOldDate(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {error && <div className="error">{error}</div>}

        <button className="btn primary block big" onClick={() => void save()}>
          {t('save')}
        </button>

        {editing && (
          <button className="btn danger block" onClick={() => setConfirmDelete(true)}>
            {t('delete')}
          </button>
        )}
      </div>

      {dup && (
        <Sheet
          title={t('duplicatePhone', { name: dup.name })}
          onClose={() => setDup(null)}
          actions={
            <>
              <button
                className="btn"
                onClick={() => {
                  const goto = dup.id
                  setDup(null)
                  nav(`/c/${goto}`)
                }}
              >
                {t('openCustomer')}
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  setDup(null)
                  void save(true)
                }}
              >
                {t('createAnyway')}
              </button>
            </>
          }
        />
      )}

      {confirmDelete && existing && (
        <Sheet
          title={t('confirmDeleteCustomer', { name: existing.name })}
          onClose={() => setConfirmDelete(false)}
          actions={
            <>
              <button className="btn" onClick={() => setConfirmDelete(false)}>
                {t('cancel')}
              </button>
              <button className="btn danger" onClick={() => void removeCustomer()}>
                {t('delete')}
              </button>
            </>
          }
        >
          <div className="muted">{t('cannotUndo')}</div>
        </Sheet>
      )}
    </>
  )
}
