import { Link } from 'react-router'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useBudgets, useGoals, usePayments, useWealth, useWishes } from '../../lib/queries.ts'
import { Card } from '../../ui/Card.tsx'
import { levelOf } from '../budget/level.ts'
import { nearest } from '../wishes/list.ts'
import { progressOf } from '../wishes/WishCard.tsx'
import { daysToDue } from '../payments/due.ts'
import s from './Dashboard.module.css'

function More({ to }: { to: string }) {
  const t = useT()
  return (
    <Link to={to} className={s.more}>
      {t('dashboard.seeAll')}
    </Link>
  )
}

export function BudgetWidget({ month }: { month: string }) {
  const t = useT()
  const f = useFormat()
  const budgets = useBudgets(month)
  if (!budgets.data) return null
  const items = [...budgets.data.items].sort((a, b) => b.spent / b.amount - a.spent / a.amount).slice(0, 3)

  return (
    <Card title={t('budget.title')} action={<More to="/budget" />} className={s.widget}>
      {items.length ? (
        <ul className={s.catList}>
          {items.map((i) => (
            <li key={i.categoryId}>
              <div className={s.catHead}>
                <span>
                  <i style={{ background: i.color }} />
                  {i.name}
                </span>
                <span className="num">{t('budget.of', { spent: f.money(i.spent), amount: f.money(i.amount) })}</span>
              </div>
              <div className={s.track}>
                <div className={`${s.fill} ${s[`level_${levelOf(i.spent, i.amount)}`]}`} style={{ width: `${Math.min(100, (i.spent / i.amount) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Link to="/budget" className={s.nudge}>
          {t('budget.nudge')}
        </Link>
      )}
    </Card>
  )
}

export function PaymentsWidget() {
  const t = useT()
  const f = useFormat()
  const payments = usePayments()
  const next = (payments.data ?? [])
    .filter((p) => p.status === 'pending')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 3)
  const debts = (useWealth().data?.assets ?? []).filter((a) => a.debt)
  if (!next.length && !debts.length) return null

  return (
    <Card title={t('payment.toPay')} action={<More to="/payments" />} className={s.widget}>
      <ul className={s.mini}>
        {next.map((p) => {
          const days = daysToDue(p.dueDate)
          return (
            <li key={p.id}>
              <span className={s.miniMain}>
                <strong>{p.name}</strong>
                <span className={days < 0 ? s.late : days <= 7 ? s.soon : ''}>
                  {days < 0 ? t('payment.overdue', { n: Math.abs(days) }) : days === 0 ? t('payment.dueToday') : f.day(p.dueDate)}
                </span>
              </span>
              <span className="num">{f.money(p.occurrenceAmount)}</span>
            </li>
          )
        })}
        {debts.length ? (
          <li>
            <span className={s.miniMain}>
              <strong>{t('wealth.debts')}</strong>
              <span>{debts.slice(0, 3).map((d) => d.name).join(', ')}{debts.length > 3 ? '…' : ''}</span>
            </span>
            <span className="num">{f.money(debts.reduce((sum, d) => sum + d.value, 0))}</span>
          </li>
        ) : null}
      </ul>
    </Card>
  )
}

export function GoalsWidget() {
  const t = useT()
  const f = useFormat()
  const goals = useGoals('personal')
  if (!goals.data?.length) return null

  return (
    <Card title={t('family.goals')} action={<More to="/goals" />} className={s.widget}>
      <ul className={s.catList}>
        {goals.data.slice(0, 3).map((g) => (
          <li key={g.id}>
            <div className={s.catHead}>
              <span>{g.name}</span>
              <span className="num">
                {f.money(g.saved)} / {f.money(g.target)}
              </span>
            </div>
            <div className={s.track}>
              <div className={`${s.fill} ${s.level_ok}`} style={{ width: `${Math.min(100, (g.saved / g.target) * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function WishWidget() {
  const t = useT()
  const f = useFormat()
  const wish = nearest(useWishes().data ?? [])
  if (!wish) return null

  return (
    <Card title={t('wish.nearest')} action={<More to="/wishes" />} className={s.widget}>
      <div className={s.catHead}>
        <Link to={`/wishes/${wish.id}`}>{wish.name}</Link>
        <span className="num">{wish.missing ? t('wish.toGo', { amount: f.money(wish.missing) }) : t('wish.ready')}</span>
      </div>
      <div className={s.track}>
        <div className={`${s.fill} ${s.level_ok}`} style={{ width: `${progressOf(wish) * 100}%` }} />
      </div>
    </Card>
  )
}
