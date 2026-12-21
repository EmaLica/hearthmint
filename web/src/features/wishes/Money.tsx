import { useState, type FormEvent } from 'react'
import { parseBalance } from '@hearthmint/shared'
import { useMe } from '../../app/session.ts'
import { api } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useAffordability, useGoals, useRefreshWishes, useWishes, type Wish } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { MoneyField } from '../../ui/MoneyField.tsx'
import { Select } from '../../ui/Select.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { NewRequest } from '../family/Requests.tsx'
import { MoveSheet } from '../goals/sheets.tsx'
import { cents } from './draft.ts'
import { Progress } from './WishCard.tsx'
import s from './Wishes.module.css'

function GoalSheet({ wish, onClose }: { wish: Wish; onClose: () => void }) {
  const t = useT()
  const f = useFormat()
  const refresh = useRefreshWishes()
  const goals = useGoals('personal')
  const wishes = useWishes()
  const taken = new Set((wishes.data ?? []).filter((w) => w.status === 'active' || w.status === 'paused').map((w) => w.goal?.id))
  const free = (goals.data ?? []).filter((g) => !taken.has(g.id))
  const [goalId, setGoalId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canCreate = !!wish.remaining
  const picked = goalId || (canCreate ? '' : String(free[0]?.id ?? ''))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!picked && !canCreate) return setError(t('wish.afford.unknown'))
    setBusy(true)
    try {
      await api(`/api/wishes/${wish.id}/goal`, { json: picked ? { goalId: Number(picked) } : {} })
      await refresh()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t('wish.startGoal')}>
      <form className={s.form} onSubmit={submit}>
        <p className="muted">{t('wish.startGoalHint')}</p>
        <Select label={t('wish.goalPick')} value={picked} onChange={(e) => setGoalId(e.target.value)}>
          {canCreate ? <option value="">{t('wish.goalNew', { amount: f.money(wish.remaining!) })}</option> : null}
          {free.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} · {f.money(g.saved)} / {f.money(g.target)}
            </option>
          ))}
        </Select>
        {error ? <p className={s.error} role="alert">{error}</p> : null}
        <Button variant="primary" size="lg" block loading={busy}>
          {t(picked ? 'wish.goalLink' : 'wish.startGoal')}
        </Button>
      </form>
    </Sheet>
  )
}

export function MoneyCard({ wish, open }: { wish: Wish; open: boolean }) {
  const t = useT()
  const f = useFormat()
  const me = useMe()
  const refresh = useRefreshWishes()
  const [dialog, setDialog] = useState<'goal' | 'contribute' | 'withdraw' | 'ask' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { goal, remaining, missing } = wish

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await refresh()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={t('wish.money')}>
      <div className={s.stack}>
        {wish.spent ? <span className={s.sub}>{t('wish.spent', { amount: f.money(wish.spent) })}</span> : null}
        {!open && goal ? <p className="muted">{t('wish.goalLeft', { amount: f.money(goal.saved) })}</p> : null}
        {open && goal ? (
          <>
            <strong className="num">{t('wish.saved', { saved: f.money(goal.saved), total: f.money(remaining ?? goal.target) })}</strong>
            <Progress value={Math.min(1, goal.saved / (remaining || goal.target))} label={t('wish.money')} />
            {missing !== null ? <span className={s.sub}>{missing > 0 ? t('wish.missing', { amount: f.money(missing) }) : t('wish.ready')}</span> : null}
            {remaining && remaining !== goal.target ? (
              <div className={s.notice}>
                <span>{t('wish.goalStale', { target: f.money(goal.target), total: f.money(remaining) })}</span>
                <Button
                  size="sm"
                  loading={busy}
                  onClick={() => run(() => api(`/api/goals/${goal.id}`, { method: 'PATCH', json: { target: remaining } }))}
                >
                  {t('wish.goalUpdate')}
                </Button>
              </div>
            ) : null}
            <div className={s.actions}>
              <Button size="sm" variant="primary" onClick={() => setDialog('contribute')}>
                {t('goal.contribute')}
              </Button>
              {goal.saved > 0 ? (
                <Button size="sm" onClick={() => setDialog('withdraw')}>
                  {t('goal.withdraw')}
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => api(`/api/wishes/${wish.id}/goal`, { method: 'DELETE' }))}>
                {t('wish.goalUnlink')}
              </Button>
            </div>
          </>
        ) : null}
        {open && !goal ? (
          <>
            <p className="muted">{t('wish.startGoalHint')}</p>
            <Button size="sm" variant="primary" onClick={() => setDialog('goal')}>
              {t('wish.startGoal')}
            </Button>
          </>
        ) : null}
        {open && missing ? (
          <Button size="sm" variant="ghost" onClick={() => setDialog('ask')}>
            {t('wish.ask')}
          </Button>
        ) : null}
        {error ? <p className={s.error} role="alert">{error}</p> : null}
      </div>
      {dialog === 'goal' ? <GoalSheet wish={wish} onClose={() => setDialog(null)} /> : null}
      {goal ? (
        <MoveSheet
          goal={dialog === 'contribute' || dialog === 'withdraw' ? goal : null}
          mode={dialog === 'withdraw' ? 'withdraw' : 'contribute'}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'ask' && me.data ? (
        <NewRequest
          me={me.data}
          open
          onOpenChange={(o) => !o && setDialog(null)}
          initial={{ amount: cents(missing), reason: wish.name }}
        />
      ) : null}
    </Card>
  )
}

function ReserveSheet({ reserve, onClose }: { reserve: number; onClose: () => void }) {
  const t = useT()
  const refresh = useRefreshWishes()
  const [value, setValue] = useState(cents(reserve))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const amount = value.trim() ? parseBalance(value, t.locale) : 0
    if (amount === null || amount < 0) return setError(t('errors.amount'))
    setBusy(true)
    try {
      await api('/api/wishes/settings', { method: 'PUT', json: { reserve: amount } })
      await refresh()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t('wish.reserveEdit')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <MoneyField label={t('wish.calcReserve')} hint={t('wish.reserveHint')} value={value} error={error} onChange={(e) => setValue(e.target.value)} autoFocus />
        <Button variant="primary" size="lg" block loading={busy}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}

export function AffordCard({ wish }: { wish: Wish }) {
  const t = useT()
  const f = useFormat()
  const afford = useAffordability(wish.id)
  const [editing, setEditing] = useState(false)
  const a = afford.data
  if (!a) return null
  const average = f.money(a.margin?.average ?? 0)

  return (
    <Card title={t('wish.afford')}>
      <div className={s.stack}>
        <span className={`${s.outcome} ${a.outcome ? s[`outcome_${a.outcome}`] : ''}`}>{t(`wish.afford.${a.outcome ?? 'unknown'}` as Key)}</span>
        <dl className={s.lines}>
          <dt>{t('wish.calcBalance')}</dt>
          <dd className="num">{f.money(a.balance)}</dd>
          <dt>{t('wish.calcPending')}</dt>
          <dd className="num">{f.money(a.pending ? -a.pending : 0)}</dd>
          <dt>
            <button type="button" className={s.linkish} onClick={() => setEditing(true)}>
              {t('wish.calcReserve')}
            </button>
          </dt>
          <dd className="num">{f.money(a.reserve ? -a.reserve : 0)}</dd>
          <dt className={s.sum}>{t('wish.calcAvailable')}</dt>
          <dd className={`num ${s.sum}`}>{f.money(a.available)}</dd>
          {a.missing !== null ? (
            <div className={s.line}>
              <dt>{t('wish.calcMissing')}</dt>
              <dd className="num">{f.money(a.missing)}</dd>
            </div>
          ) : null}
        </dl>
        {wish.partial && a.missing !== null ? <p className={s.sub}>{t('wish.calcPartial')}</p> : null}
        {a.missing ? (
          <p className={s.sub}>
            {a.month ? (
              <>
                <strong>{t('wish.when', { month: f.month(a.month, 'long') })}</strong>{' '}
                {t('wish.whenHow', {
                  amount: average,
                  income: f.money(a.margin!.income),
                  expense: f.money(a.margin!.expense),
                  house: f.money(a.margin!.house),
                })}
              </>
            ) : a.problem ? (
              t(`wish.when.${a.problem}`, { amount: average })
            ) : null}
          </p>
        ) : null}
      </div>
      {editing ? <ReserveSheet reserve={a.reserve} onClose={() => setEditing(false)} /> : null}
    </Card>
  )
}
