import { useState, type FormEvent } from 'react'
import { parseAmount, todayLocal } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useAccounts, useBudgets, useCategories, useRefreshWishes, type Wish, type WishPart } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { MoneyField } from '../../ui/MoneyField.tsx'
import { Select } from '../../ui/Select.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { AccountSelect } from '../family/AccountSelect.tsx'
import { cents } from './draft.ts'
import s from './Wishes.module.css'

const costOf = (p: WishPart) => p.options.find((o) => o.id === p.chosenId)?.total ?? 0

export function BudgetEffect({ categoryId, amount, date }: { categoryId: number | null; amount: number | null; date: string }) {
  const t = useT()
  const f = useFormat()
  const budgets = useBudgets(date.slice(0, 7))
  const budget = budgets.data?.items.find((i) => i.categoryId === categoryId)
  if (!budget || !amount) return null
  const spent = budget.spent + amount
  return (
    <p className={s.notice}>
      {spent > budget.amount
        ? t('wish.buyOver', { name: budget.name, amount: f.money(spent - budget.amount) })
        : t('wish.buyBudget', { name: budget.name, spent: f.money(spent), amount: f.money(budget.amount) })}
    </p>
  )
}

export function CategorySelect({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const t = useT()
  const categories = useCategories()
  return (
    <Select label={t('quick.category')} value={value ?? ''} onChange={(e) => onChange(Number(e.target.value) || null)}>
      <option value="">{t('wish.buyNoCategory')}</option>
      {(categories.data ?? [])
        .filter((c) => c.kind === 'expense' && !c.archived)
        .map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
    </Select>
  )
}

export function BuySheet({ wish, onClose }: { wish: Wish; onClose: () => void }) {
  const t = useT()
  const f = useFormat()
  const refresh = useRefreshWishes()
  const left = wish.parts.filter((p) => !p.purchaseId)
  const [id] = useState(() => crypto.randomUUID())
  const [picked, setPicked] = useState(() => new Set(left.map((p) => p.id)))
  const suggested = left.filter((p) => picked.has(p.id)).reduce((sum, p) => sum + costOf(p), 0)
  const [typed, setTyped] = useState<string | null>(null)
  const accounts = useAccounts()
  const [accountId, setAccountId] = useState<number | null>(
    () => accounts.data?.find((a) => a.scope === 'personal' && a.kind === 'checking' && !a.archived)?.id ?? null,
  )
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [date, setDate] = useState(todayLocal)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const value = typed ?? cents(suggested)
  const amount = parseAmount(value, t.locale)
  const fromGoal = Math.min(wish.goal?.saved ?? 0, amount ?? 0)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!amount) return setError(t('errors.amount'))
    if (!accountId || !date || !picked.size) return setError(t('errors.required'))
    setBusy(true)
    try {
      await api(`/api/wishes/${wish.id}/purchase`, { json: { id, accountId, categoryId, amount, date, partIds: [...picked] } })
      await refresh()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t('wish.buyTitle', { name: wish.name })}>
      <form className={s.form} onSubmit={submit} noValidate>
        {left.length > 1 ? (
          <fieldset className={s.checks}>
            <legend>{t('wish.buyParts')}</legend>
            {left.map((p) => (
              <label key={p.id} className={s.check}>
                <input
                  type="checkbox"
                  checked={picked.has(p.id)}
                  onChange={() =>
                    setPicked((old) => {
                      const next = new Set(old)
                      if (!next.delete(p.id)) next.add(p.id)
                      return next
                    })
                  }
                />
                {p.name}
                {costOf(p) ? <span className="num">{f.money(costOf(p))}</span> : null}
              </label>
            ))}
          </fieldset>
        ) : null}
        <MoneyField label={t('wish.buyAmount')} value={value} onChange={(e) => setTyped(e.target.value)} />
        <AccountSelect label={t('wish.buyAccount')} value={accountId} onChange={setAccountId} personalOnly />
        <div className={s.two}>
          <CategorySelect value={categoryId} onChange={setCategoryId} />
          <Field label={t('quick.date')} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <BudgetEffect categoryId={categoryId} amount={amount} date={date || todayLocal()} />
        {fromGoal > 0 ? <p className={s.sub}>{t('wish.buyFromGoal', { amount: f.money(fromGoal) })}</p> : null}
        {error ? <p className={s.error} role="alert">{error}</p> : null}
        <Button variant="primary" size="lg" block loading={busy}>
          {t('wish.buyConfirm')}
        </Button>
      </form>
    </Sheet>
  )
}
