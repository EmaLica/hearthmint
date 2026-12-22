import { useEffect, useState, type FormEvent } from 'react'
import { parseAmount, todayLocal } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useAccounts, useCategories, useRefreshPayments, type PersonalPayment } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { AlreadyThere } from './AlreadyThere.tsx'
import s from './Payments.module.css'

type Recurrence = PersonalPayment['recurrence']
type Mode = PersonalPayment['bookingMode']
const recurrences: Recurrence[] = ['none', 'monthly', 'quarterly', 'semiannual', 'annual']

export function PaymentForm({
  payment,
  onClose,
  onArchive,
}: {
  payment?: PersonalPayment | null
  onClose: () => void
  onArchive?: () => void
}) {
  const t = useT()
  const accounts = useAccounts()
  const categories = useCategories()
  const refresh = useRefreshPayments()
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [dueDate, setDueDate] = useState(todayLocal())
  const [recurrence, setRecurrence] = useState<Recurrence>('none')
  const [bookingMode, setBookingMode] = useState<Mode>('on_payment')
  const [accountId, setAccountId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [busy, setBusy] = useState(false)
  const personalAccounts = (accounts.data ?? []).filter((a) => a.scope === 'personal' && !a.archived)
  const expenseCategories = (categories.data ?? []).filter((c) => c.kind === 'expense')

  useEffect(() => {
    setName(payment?.name ?? '')
    setAmount(payment ? (payment.occurrenceAmount / 100).toFixed(2).replace('.', ',') : '')
    setDueDate(payment?.dueDate ?? todayLocal())
    setRecurrence(payment?.recurrence ?? 'none')
    setBookingMode(payment?.bookingMode ?? 'on_payment')
    setAccountId(String(payment?.accountId ?? personalAccounts[0]?.id ?? ''))
    setCategoryId(String(payment?.categoryId ?? ''))
  }, [payment, accounts.data])

  async function save(e: FormEvent) {
    e.preventDefault()
    const cents = parseAmount(amount, t.locale)
    if (!name.trim() || !cents || !dueDate || (bookingMode === 'immediate' && !accountId)) return
    setBusy(true)
    try {
      const body = {
        name: name.trim(), amount: cents, dueDate, recurrence, bookingMode,
        ...(accountId ? { accountId: Number(accountId) } : {}),
        categoryId: categoryId ? Number(categoryId) : null,
      }
      await api(payment ? `/api/payments/${payment.id}` : '/api/payments', {
        method: payment ? 'PATCH' : 'POST', json: body,
      })
      await refresh()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={payment ? t('payment.edit') : t('payment.new')}>
      <form className={s.form} onSubmit={save}>
        <Field label={t('payment.name')} value={name} onChange={(e) => setName(e.target.value)} required />
        {payment ? null : <AlreadyThere name={name} />}
        <div className={s.row}>
          <Field label={t('payment.amount')} inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          <Field label={t('payment.due')} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
        </div>
        <label className={s.selectField}>
          <span>{t('payment.recurrence')}</span>
          <select value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)}>
            {recurrences.map((r) => <option key={r} value={r}>{t(`payment.rec.${r}` as Key)}</option>)}
          </select>
        </label>
        <label className={s.selectField}>
          <span>{t('payment.bookingMode')}</span>
          <select aria-label={t('payment.bookingMode')} value={bookingMode} onChange={(e) => setBookingMode(e.target.value as Mode)}>
            <option value="on_payment">{t('payment.whenPaid')}</option>
            <option value="immediate">{t('payment.now')}</option>
          </select>
        </label>
        {bookingMode === 'immediate' ? (
          <label className={s.selectField}>
            <span>{t('payment.account')}</span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
              {personalAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        ) : null}
        <label className={s.selectField}>
          <span>{t('payment.category')}</span>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">{t('payment.noCategory')}</option>
            {expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <Button type="submit" variant="primary" size="lg" block loading={busy}>{t('common.save')}</Button>
        {onArchive ? <Button type="button" variant="ghost" block disabled={busy} onClick={onArchive}>{t('payment.archive')}</Button> : null}
      </form>
    </Sheet>
  )
}
