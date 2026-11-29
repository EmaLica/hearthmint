import { useEffect, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { parseAmount } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useGoals, useRefreshFamily, type Goal } from '../../lib/queries.ts'
import { Card } from '../../ui/Card.tsx'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { FamilyHeader } from './FamilyHeader.tsx'
import { AccountSelect, AmountField } from './AccountSelect.tsx'
import s from './family.module.css'

function NewGoal({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT()
  const refresh = useRefreshFamily()
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const cents = parseAmount(target, t.locale)
    if (!name.trim() || !cents) return setError(t('errors.required'))
    setBusy(true)
    try {
      await api('/api/goals', { json: { name: name.trim(), target: cents, ...(dueDate ? { dueDate } : {}) } })
      await refresh()
      setName('')
      setTarget('')
      setDueDate('')
      setError(null)
      onOpenChange(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('goal.new')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <Field label={t('goal.name')} placeholder={t('goal.namePlaceholder')} value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus />
        <div className={s.row2}>
          <AmountField label={t('goal.target')} value={target} onChange={setTarget} />
          <Field label={t('goal.due')} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <Button variant="primary" size="lg" block loading={busy}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}

function Contribute({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const t = useT()
  const refresh = useRefreshFamily()
  const [accountId, setAccountId] = useState<number | null>(null)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(() => crypto.randomUUID())
  useEffect(() => setAttempt(crypto.randomUUID()), [goal])

  async function submit() {
    const cents = parseAmount(amount, t.locale)
    if (!goal || !accountId || !cents) return
    setBusy(true)
    try {
      await api(`/api/goals/${goal.id}/contribute`, { json: { id: attempt, accountId, amount: cents } })
      await refresh()
      setAmount('')
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={!!goal} onOpenChange={(o) => !o && onClose()} title={goal ? t('goal.contributeTitle', { name: goal.name }) : ''}>
      <div className={s.form}>
        <AmountField label={t('quick.amount')} value={amount} onChange={setAmount} />
        <AccountSelect label={t('goal.from')} value={accountId} onChange={setAccountId} personalOnly />
        <Button variant="primary" size="lg" block loading={busy} disabled={!parseAmount(amount, t.locale)} onClick={submit}>
          {t('goal.contribute')}
        </Button>
      </div>
    </Sheet>
  )
}

export function GoalsPage() {
  const t = useT()
  const f = useFormat()
  const goals = useGoals()
  const [adding, setAdding] = useState(false)
  const [contributing, setContributing] = useState<Goal | null>(null)

  return (
    <>
      <FamilyHeader />
      <div className={s.toolbar}>
        <span className={s.label}>{t('family.goals')}</span>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus size={14} />
          {t('goal.new')}
        </Button>
      </div>
      <div className={s.grid}>
        {(goals.data ?? []).map((g) => {
          const pct = Math.min(100, (g.saved / g.target) * 100)
          const byUser = new Map<number, { name: string; color: string; amount: number }>()
          for (const c of g.contributions) {
            const cur = byUser.get(c.user.id) ?? { name: c.user.name, color: c.user.color, amount: 0 }
            byUser.set(c.user.id, { ...cur, amount: cur.amount + c.amount })
          }
          return (
            <Card key={g.id} className={`${s.span6} ${s.goal}`}>
              <div className={s.goalTop}>
                <div>
                  <h3>{g.name}</h3>
                  <span className={s.sub}>{g.dueDate ? f.day(g.dueDate) : ''}</span>
                </div>
                <Button size="sm" variant="primary" onClick={() => setContributing(g)}>
                  <Plus size={14} />
                  {t('goal.contribute')}
                </Button>
              </div>
              <div className={`num ${s.big}`} style={{ marginTop: 0 }}>
                {f.money(g.saved)}
              </div>
              <div className={s.track} style={{ height: 8 }}>
                <div className={`${s.fill} ${s.fillGoal}`} style={{ width: `${pct}%` }} />
              </div>
              <span className={s.sub}>
                {g.saved >= g.target
                  ? t('goal.reached')
                  : `${t('goal.saved', { saved: f.money(g.saved), target: f.money(g.target) })} · ${t('goal.left', { amount: f.money(g.target - g.saved) })}`}
              </span>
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
            </Card>
          )
        })}
      </div>
      {goals.isSuccess && !goals.data.length ? <p className={s.empty}>{t('goal.none')}</p> : null}
      <NewGoal open={adding} onOpenChange={setAdding} />
      <Contribute goal={contributing} onClose={() => setContributing(null)} />
    </>
  )
}
