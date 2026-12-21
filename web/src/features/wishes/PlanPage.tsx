import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { parseBalance, planTimeline, todayLocal } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useWishPlan, type WishPlan } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { ErrorState } from '../../ui/ErrorState.tsx'
import { MoneyField } from '../../ui/MoneyField.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import { cents } from './draft.ts'
import s from './Wishes.module.css'

type Item = WishPlan['items'][number]
const priced = (i: Item): i is Item & { missing: number } => i.missing !== null

function Planner({ plan }: { plan: WishPlan }) {
  const t = useT()
  const f = useFormat()
  const qc = useQueryClient()
  const [typed, setTyped] = useState(cents(plan.monthly))
  const [items, setItems] = useState(plan.items)
  const [failed, setFailed] = useState(false)
  useEffect(() => setItems(plan.items), [plan.items])

  const monthly = typed.trim() ? parseBalance(typed, t.locale) : 0
  const valid = monthly !== null && monthly >= 0
  const timeline = planTimeline(items.filter(priced), valid ? monthly : 0, todayLocal())
  const unpriced = items.filter((i) => !priced(i))

  async function save(next: Item[]) {
    if (!valid) return
    try {
      const saved = await api<WishPlan>('/api/wishes/plan', { method: 'PUT', json: { monthly, order: next.map((i) => i.id) } })
      qc.setQueryData(['wishes', 'plan'], saved)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  function move(id: number, by: 1 | -1) {
    const next = timeline.map((p) => p.item as Item)
    const from = next.findIndex((i) => i.id === id)
    next.splice(from + by, 0, next.splice(from, 1)[0]!)
    const all = [...next, ...unpriced]
    setItems(all)
    void save(all)
  }

  return (
    <Card title={t('wish.plan')}>
      <div className={s.form}>
        <p className="muted">{t('wish.planHint')}</p>
        <MoneyField
          label={t('wish.planMonthly')}
          value={typed}
          error={valid ? null : t('errors.amount')}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={() => void save(items)}
        />
        {timeline.length ? (
          <ol className={s.plan}>
            {timeline.map(({ item, month, months }, i) => (
              <li key={item.id}>
                <span className={s.planMain}>
                  <Link to={`/wishes/${item.id}`}>{item.name}</Link>
                  <span className={s.sub}>
                    {t('wish.missing', { amount: f.money(item.missing) })}
                    {item.partial ? ` · ${t('wish.partial')}` : ''}
                  </span>
                </span>
                <span className={s.planDate}>{months === 0 ? t('wish.planReady') : month ? f.month(month, 'long') : t('wish.planNoDate')}</span>
                <span className={s.icons}>
                  <Button size="sm" variant="ghost" disabled={i === 0} aria-label={t('wish.moveUp', { name: item.name })} onClick={() => move(item.id, -1)}>
                    <ArrowUp size={14} />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={i === timeline.length - 1}
                    aria-label={t('wish.moveDown', { name: item.name })}
                    onClick={() => move(item.id, 1)}
                  >
                    <ArrowDown size={14} />
                  </Button>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">{t('wish.planNone')}</p>
        )}
        {unpriced.length ? <p className={s.sub}>{t('wish.planUnpriced', { names: unpriced.map((i) => i.name).join(', ') })}</p> : null}
        {failed ? <p className={s.error} role="alert">{t('common.error')}</p> : null}
      </div>
    </Card>
  )
}

export function PlanPage() {
  const t = useT()
  const plan = useWishPlan()
  return (
    <>
      <PersonalHeader />
      <Link to="/wishes" className={s.back}>
        <ChevronLeft size={16} aria-hidden />
        {t('wish.back')}
      </Link>
      {plan.isError ? <ErrorState onRetry={() => void plan.refetch()} /> : null}
      {plan.data ? <Planner plan={plan.data} /> : null}
    </>
  )
}
