import { useState, type FormEvent } from 'react'
import { parseAmount, todayLocal } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useAccounts, useCategories, useRefreshPayments, type Asset, type PersonalPayment } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { MoneyField } from '../../ui/MoneyField.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import s from './Payments.module.css'

const cents = (n: number) => (n / 100).toFixed(2).replace('.', ',')

export function PayForm({ payment, debt, onClose }: { payment?: PersonalPayment; debt?: Asset; onClose: () => void }) {
  const t = useT()
  const f = useFormat()
  const refresh = useRefreshPayments()
  const accounts = useAccounts()
  const categories = useCategories()
  // mutui e prestiti si pagano a rate: la cifra la scrive chi paga
  const [amount, setAmount] = useState(payment ? cents(payment.occurrenceAmount) : debt?.kind === 'debt' ? cents(debt.value) : '')
  const [picked, setPicked] = useState(payment?.accountId ? String(payment.accountId) : '')
  const [categoryId, setCategoryId] = useState(String(payment?.categoryId ?? ''))
  const [date, setDate] = useState(todayLocal())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const personalAccounts = (accounts.data ?? []).filter((a) => a.scope === 'personal' && !a.archived)
  const expenseCategories = (categories.data ?? []).filter((c) => c.kind === 'expense')
  const accountId = picked || String(personalAccounts[0]?.id ?? '')

  async function confirm(e: FormEvent) {
    e.preventDefault()
    const value = parseAmount(amount, t.locale)
    if (!value || !accountId) return setError(t('errors.required'))
    if (debt && value > debt.value) return setError(t('payment.tooMuch', { amount: f.money(debt.value) }))
    setBusy(true)
    try {
      const body = { amount: value, accountId: Number(accountId), categoryId: categoryId ? Number(categoryId) : null, date }
      if (debt) await api(`/api/wealth/assets/${debt.id}/pay`, { json: body })
      else await api(`/api/payments/${payment!.id}/pay`, { json: { ...body, occurrenceId: payment!.occurrenceId } })
      await refresh()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={t('payment.confirmTitle', { name: (payment ?? debt)!.name })}>
      <form className={s.form} onSubmit={confirm} noValidate>
        {debt ? <p className={s.hint}>{t('payment.debtLeft', { amount: f.money(debt.value) })}</p> : null}
        <MoneyField label={t('payment.amount')} value={amount} onChange={(e) => setAmount(e.target.value)} error={error} />
        <label className={s.selectField}>
          <span>{t('payment.account')}</span>
          <select value={accountId} onChange={(e) => setPicked(e.target.value)} required>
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
        <Field label={t('payment.paidOn')} type="date" max={debt ? todayLocal() : undefined} value={date} onChange={(e) => setDate(e.target.value)} />
        <Button type="submit" variant="primary" size="lg" block loading={busy}>{t('payment.confirm')}</Button>
      </form>
    </Sheet>
  )
}
