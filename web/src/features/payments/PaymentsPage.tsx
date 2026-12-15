import { useEffect, useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { parseAmount, todayLocal } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useAccounts, useCategories, usePayments, useRefreshPayments, type PersonalPayment } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { ConfirmSheet } from '../../ui/ConfirmSheet.tsx'
import { Field } from '../../ui/Field.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import s from './Payments.module.css'

type Recurrence = PersonalPayment['recurrence']
type Mode = PersonalPayment['bookingMode']
const recurrences: Recurrence[] = ['none', 'monthly', 'quarterly', 'semiannual', 'annual']

function PaymentForm({
  payment,
  defaultRecurrence,
  onClose,
}: {
  payment?: PersonalPayment | null
  defaultRecurrence: Recurrence
  onClose: () => void
}) {
  const t = useT()
  const accounts = useAccounts()
  const categories = useCategories()
  const refresh = useRefreshPayments()
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [dueDate, setDueDate] = useState(todayLocal())
  const [recurrence, setRecurrence] = useState<Recurrence>(defaultRecurrence)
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
    setRecurrence(payment?.recurrence ?? defaultRecurrence)
    setBookingMode(payment?.bookingMode ?? 'on_payment')
    setAccountId(String(payment?.accountId ?? personalAccounts[0]?.id ?? ''))
    setCategoryId(String(payment?.categoryId ?? ''))
  }, [payment, defaultRecurrence, accounts.data])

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
    <Sheet open onOpenChange={(open) => !open && onClose()} title={payment ? t('payment.edit') : t(recurrence === 'none' ? 'payment.new' : 'payment.newRecurring')}>
      <form className={s.form} onSubmit={save}>
        <Field label={t('payment.name')} value={name} onChange={(e) => setName(e.target.value)} required />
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
      </form>
    </Sheet>
  )
}

function PayForm({ payment, onClose }: { payment: PersonalPayment | null; onClose: () => void }) {
  const t = useT()
  const refresh = useRefreshPayments()
  const accounts = useAccounts()
  const categories = useCategories()
  const [amount, setAmount] = useState('')
  const [accountId, setAccountId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [date, setDate] = useState(todayLocal())
  const [busy, setBusy] = useState(false)
  const personalAccounts = (accounts.data ?? []).filter((a) => a.scope === 'personal' && !a.archived)
  const expenseCategories = (categories.data ?? []).filter((c) => c.kind === 'expense')

  useEffect(() => {
    setAmount(payment ? (payment.occurrenceAmount / 100).toFixed(2).replace('.', ',') : '')
    setAccountId(String(payment?.accountId ?? personalAccounts[0]?.id ?? ''))
    setCategoryId(String(payment?.categoryId ?? ''))
    setDate(todayLocal())
  }, [payment, accounts.data])

  async function confirm(e: FormEvent) {
    e.preventDefault()
    if (!payment || !accountId) return
    const cents = parseAmount(amount, t.locale)
    if (!cents) return
    setBusy(true)
    try {
      await api(`/api/payments/${payment.id}/pay`, {
        method: 'POST',
        json: {
          occurrenceId: payment.occurrenceId, amount: cents, accountId: Number(accountId),
          categoryId: categoryId ? Number(categoryId) : null, date,
        },
      })
      await refresh()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={!!payment} onOpenChange={(open) => !open && onClose()} title={payment ? t('payment.confirmTitle', { name: payment.name }) : ''}>
      <form className={s.form} onSubmit={confirm}>
        <Field label={t('payment.amount')} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <label className={s.selectField}>
          <span>{t('payment.account')}</span>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
            {personalAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className={s.selectField}>
          <span>{t('payment.category')}</span>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">{t('payment.noCategory')}</option>
            {expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <Field label={t('payment.paidOn')} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <Button type="submit" variant="primary" size="lg" block loading={busy}>{t('payment.confirm')}</Button>
      </form>
    </Sheet>
  )
}

export function PaymentsPage() {
  const t = useT()
  const f = useFormat()
  const payments = usePayments()
  const refresh = useRefreshPayments()
  const [view, setView] = useState<'single' | 'recurring'>('single')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<PersonalPayment | null>(null)
  const [paying, setPaying] = useState<PersonalPayment | null>(null)
  const [archiving, setArchiving] = useState<PersonalPayment | null>(null)
  const [busy, setBusy] = useState(false)
  const rows = (payments.data ?? []).filter((p) => (view === 'recurring') === (p.recurrence !== 'none'))
  const dueStatus = (date: string) => {
    const days = Math.round((new Date(`${date}T00:00:00`).getTime() - new Date(`${todayLocal()}T00:00:00`).getTime()) / 86_400_000)
    return days < 0 ? t('payment.overdue', { n: Math.abs(days) }) : days === 0 ? t('payment.dueToday') : t('payment.upcoming')
  }

  async function archive(payment: PersonalPayment) {
    setBusy(true)
    try {
      await api(`/api/payments/${payment.id}`, { method: 'DELETE' })
      await refresh()
      setArchiving(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PersonalHeader />
      <div className={s.page}>
        <Card
          title={t('payment.title')}
          action={<Button size="sm" onClick={() => setAdding(true)}><Plus size={14} />{t(view === 'single' ? 'payment.new' : 'payment.newRecurring')}</Button>}
        >
          <div className={s.tabs}>
            <button type="button" aria-pressed={view === 'single'} onClick={() => setView('single')}>{t('payment.tabOneOff')}</button>
            <button type="button" aria-pressed={view === 'recurring'} onClick={() => setView('recurring')}>{t('payment.tabRecurring')}</button>
          </div>
          {payments.isLoading ? <p className={s.empty}>{t('common.loading')}</p> : rows.length ? (
            <ul className={s.list}>
              {rows.map((p) => (
                <li key={p.id}>
                  <div className={s.name}>
                    <strong>{p.name}</strong>
                    <span>{f.day(p.dueDate)} · {t(`payment.rec.${p.recurrence}` as Key)} · {dueStatus(p.dueDate)} · {t(p.bookingMode === 'immediate' ? 'payment.now' : 'payment.whenPaid')}</span>
                  </div>
                  <span className={`num ${s.amount}`}>{f.money(p.occurrenceAmount)}</span>
                  {p.status === 'pending' ? <Button size="sm" variant="primary" onClick={() => setPaying(p)}>{t('payment.confirm')}</Button> : <span className={s.paid}>{t('payment.paid')}</span>}
                  <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>{t('payment.edit')}</Button>
                  <Button size="sm" variant="ghost" aria-label={t('payment.archive')} onClick={() => setArchiving(p)}><Trash2 size={14} /></Button>
                </li>
              ))}
            </ul>
          ) : <p className={s.empty}>{t(view === 'single' ? 'payment.none' : 'payment.noneRecurring')}</p>}
        </Card>
      </div>
      {adding ? <PaymentForm key={view} defaultRecurrence={view === 'single' ? 'none' : 'monthly'} onClose={() => setAdding(false)} /> : null}
      {editing ? <PaymentForm payment={editing} defaultRecurrence={editing.recurrence} onClose={() => setEditing(null)} /> : null}
      <PayForm payment={paying} onClose={() => setPaying(null)} />
      <ConfirmSheet
        open={!!archiving}
        title={archiving ? t('payment.archiveConfirm', { name: archiving.name }) : ''}
        confirmLabel={t('payment.archive')}
        busy={busy}
        onConfirm={() => archiving && archive(archiving)}
        onClose={() => setArchiving(null)}
      />
    </>
  )
}
