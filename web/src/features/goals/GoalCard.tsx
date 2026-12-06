import { Pencil, Plus, Trash2 } from 'lucide-react'
import { todayLocal } from '@hearthmint/shared'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import type { Goal } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import s from '../family/family.module.css'

// quanto mettere da parte ogni mese per arrivare alla data, null se non serve
export function monthlyNeed(goal: Goal, today = todayLocal()) {
  const left = goal.target - goal.saved
  if (!goal.dueDate || left <= 0) return null
  const days = (Date.parse(goal.dueDate) - Date.parse(today)) / 86_400_000
  if (days <= 0) return null
  return Math.ceil(left / Math.max(1, Math.round(days / 30.4)))
}

export function GoalCard({
  goal,
  canManage,
  className,
  onContribute,
  onWithdraw,
  onEdit,
  onDelete,
}: {
  goal: Goal
  canManage: boolean
  className?: string
  onContribute: () => void
  onWithdraw: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const t = useT()
  const f = useFormat()
  const pct = Math.min(100, (goal.saved / goal.target) * 100)
  const need = monthlyNeed(goal)
  const late = !!goal.dueDate && goal.dueDate < todayLocal() && goal.saved < goal.target

  const byUser = new Map<number, { name: string; color: string; amount: number }>()
  for (const c of goal.contributions) {
    const cur = byUser.get(c.user.id) ?? { name: c.user.name, color: c.user.color, amount: 0 }
    byUser.set(c.user.id, { ...cur, amount: cur.amount + c.amount })
  }

  return (
    <Card className={`${className ?? ''} ${s.goal}`}>
      <div className={s.goalTop}>
        <div>
          <h3>{goal.name}</h3>
          <span className={s.sub}>{goal.dueDate ? `${f.day(goal.dueDate)}${late ? ` · ${t('goal.overdue')}` : ''}` : ''}</span>
        </div>
        <Button size="sm" variant="primary" onClick={onContribute}>
          <Plus size={14} />
          {t('goal.contribute')}
        </Button>
      </div>
      <div className={`num ${s.big}`} style={{ marginTop: 0 }}>
        {f.money(goal.saved)}
      </div>
      <div
        className={s.track}
        style={{ height: 8 }}
        role="progressbar"
        aria-label={goal.name}
        aria-valuemin={0}
        aria-valuemax={goal.target}
        aria-valuenow={Math.min(goal.saved, goal.target)}
      >
        <div className={`${s.fill} ${s.fillGoal}`} style={{ width: `${pct}%` }} />
      </div>
      <span className={s.sub}>
        {goal.saved >= goal.target
          ? t('goal.reached')
          : `${t('goal.saved', { saved: f.money(goal.saved), target: f.money(goal.target) })} · ${t('goal.left', { amount: f.money(goal.target - goal.saved) })}`}
      </span>
      {need ? <span className={s.sub}>{t('goal.perMonth', { amount: f.money(need) })}</span> : null}
      {byUser.size ? (
        <div className={s.chips}>
          {[...byUser.values()].map((u) => (
            <span key={u.name} className={s.chip}>
              <i style={{ background: u.color }} />
              {u.name} <span className="num">{f.money(u.amount)}</span>
            </span>
          ))}
        </div>
      ) : null}
      {canManage ? (
        <div className={s.actions}>
          {goal.saved > 0 ? (
            <Button size="sm" variant="ghost" onClick={onWithdraw}>
              {t('goal.withdraw')}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" aria-label={t('goal.edit')} onClick={onEdit}>
            <Pencil size={14} />
          </Button>
          <Button size="sm" variant="ghost" aria-label={t('goal.delete')} onClick={onDelete}>
            <Trash2 size={14} />
          </Button>
        </div>
      ) : null}
    </Card>
  )
}
