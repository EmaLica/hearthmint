import { useMemo, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { parseAmount, todayLocal } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useBudgets, useCategories, useInvalidateMoney, useSummary, type BudgetItem } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { MoneyField } from '../../ui/MoneyField.tsx'
import { Select } from '../../ui/Select.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import s from './Budget.module.css'

type Level = 'ok' | 'warn' | 'over'

const levelOf = (spent: number, amount: number): Level => (spent > amount ? 'over' : spent >= amount * 0.85 ? 'warn' : 'ok')

// quanto del mese è passato, solo per il mese corrente
function paceOf(month: string) {
  const today = todayLocal()
  if (month !== today.slice(0, 7)) return null
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  return d / new Date(y, m, 0).getDate()
}

function Bar({ label, spent, amount, pace }: { label: string; spent: number; amount: number; pace: number | null }) {
  return (
    <div
      className={s.track}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={amount}
      aria-valuenow={Math.min(spent, amount)}
    >
      <div className={`${s.fill} ${s[levelOf(spent, amount)]}`} style={{ width: `${Math.min(100, (spent / amount) * 100)}%` }} />
      {pace !== null ? <i className={s.pace} style={{ left: `${pace * 100}%` }} /> : null}
    </div>
  )
}

function BudgetSheet({
  item,
  month,
  budgeted,
  onClose,
}: {
  item: BudgetItem | 'new'
  month: string
  budgeted: Set<number>
  onClose: () => void
}) {
  const t = useT()
  const f = useFormat()
  const categories = useCategories()
  const summary = useSummary(month)
  const refresh = useInvalidateMoney()
  const isNew = item === 'new'
  const free = (categories.data ?? []).filter((c) => c.kind === 'expense' && !c.archived && !budgeted.has(c.id))
  const [categoryId, setCategoryId] = useState(() => (isNew ? '' : String(item.categoryId)))
  const [amount, setAmount] = useState(() => (isNew ? '' : (item.amount / 100).toFixed(2).replace('.', ',')))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const chosen = isNew ? Number(categoryId || free[0]?.id) : item.categoryId
  const monthSpent = summary.data?.byCategory.find((c) => c.categoryId === chosen)?.amount

  async function save(e: FormEvent) {
    e.preventDefault()
    const cents = parseAmount(amount, t.locale)
    if (!chosen || !cents) return setError(t('errors.required'))
    setBusy(true)
    try {
      await api(`/api/budgets/${chosen}`, { method: 'PUT', json: { amount: cents } })
      await refresh()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (isNew) return
    setBusy(true)
    try {
      await api(`/api/budgets/${item.categoryId}`, { method: 'DELETE' })
      await refresh()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={isNew ? t('budget.new') : item.name}>
      <form className={s.form} onSubmit={save} noValidate>
        {isNew ? (
          <Select label={t('budget.category')} value={categoryId || String(free[0]?.id ?? '')} onChange={(e) => setCategoryId(e.target.value)}>
            {free.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        ) : null}
        <MoneyField
          label={t('budget.amount')}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={error}
          hint={monthSpent ? t('budget.spentHint', { amount: f.money(monthSpent) }) : undefined}
          autoFocus
        />
        <Button type="submit" variant="primary" size="lg" block loading={busy}>
          {t('common.save')}
        </Button>
        {!isNew ? (
          <Button type="button" variant="ghost" block disabled={busy} onClick={remove}>
            {t('budget.remove')}
          </Button>
        ) : null}
      </form>
    </Sheet>
  )
}

export function BudgetPage() {
  const t = useT()
  const f = useFormat()
  const [month, setMonth] = useState(() => todayLocal().slice(0, 7))
  const budgets = useBudgets(month)
  const categories = useCategories()
  const [editing, setEditing] = useState<BudgetItem | 'new' | null>(null)

  const items = budgets.data?.items ?? []
  const budgeted = useMemo(() => new Set(items.map((i) => i.categoryId)), [items])
  const canAdd = (categories.data ?? []).some((c) => c.kind === 'expense' && !c.archived && !budgeted.has(c.id))
  const total = items.reduce((sum, i) => sum + i.amount, 0)
  const spent = items.reduce((sum, i) => sum + i.spent, 0)
  const pace = paceOf(month)

  return (
    <>
      <PersonalHeader month={month} onMonth={setMonth} />
      <div className={s.page}>
        {budgets.isError ? (
          <Card>
            <p className={s.empty}>{t('common.error')}</p>
            <Button size="sm" onClick={() => budgets.refetch()}>
              {t('common.retry')}
            </Button>
          </Card>
        ) : null}

        {items.length ? (
          <Card className={s.summary}>
            <span className={s.label}>{t('budget.total')}</span>
            <div className={`num ${s.big} ${spent > total ? s.negative : ''}`}>
              {spent > total ? t('budget.over', { amount: f.money(spent - total) }) : t('budget.left', { amount: f.money(total - spent) })}
            </div>
            <Bar label={t('budget.total')} spent={spent} amount={total} pace={pace} />
            <span className={s.sub}>{t('budget.of', { spent: f.money(spent), amount: f.money(total) })}</span>
            {budgets.data!.otherSpent > 0 ? <span className={s.sub}>{t('budget.other', { amount: f.money(budgets.data!.otherSpent) })}</span> : null}
          </Card>
        ) : null}

        <Card
          title={t('budget.title')}
          action={
            canAdd ? (
              <Button size="sm" onClick={() => setEditing('new')}>
                <Plus size={14} />
                {t('budget.new')}
              </Button>
            ) : undefined
          }
        >
          {items.length ? (
            <ul className={s.list}>
              {items.map((i) => (
                <li key={i.categoryId}>
                  <button type="button" className={s.row} onClick={() => setEditing(i)}>
                    <span className={s.head}>
                      <span className={s.name}>
                        <i style={{ background: i.color }} />
                        {i.name}
                      </span>
                      <span className={`num ${s.figures}`}>{t('budget.of', { spent: f.money(i.spent), amount: f.money(i.amount) })}</span>
                    </span>
                    <Bar label={i.name} spent={i.spent} amount={i.amount} pace={pace} />
                    <span className={`${s.status} ${s[`text_${levelOf(i.spent, i.amount)}`]}`}>
                      {i.spent > i.amount ? t('budget.over', { amount: f.money(i.spent - i.amount) }) : t('budget.left', { amount: f.money(i.amount - i.spent) })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : budgets.isSuccess ? (
            <div className={s.blank}>
              <p>{t('budget.none')}</p>
              <p className={s.sub}>{t('budget.noneBody')}</p>
              <Button variant="primary" onClick={() => setEditing('new')}>
                <Plus size={14} />
                {t('budget.new')}
              </Button>
            </div>
          ) : (
            <p className={s.empty}>{t('common.loading')}</p>
          )}
        </Card>
      </div>
      {editing ? <BudgetSheet key={editing === 'new' ? 'new' : editing.categoryId} item={editing} month={month} budgeted={budgeted} onClose={() => setEditing(null)} /> : null}
    </>
  )
}
