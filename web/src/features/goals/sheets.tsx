import { useEffect, useState, type FormEvent } from 'react'
import { parseAmount } from '@hearthmint/shared'
import { api, ApiError } from '../../lib/api.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useRefreshFamily, type Goal } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { MoneyField } from '../../ui/MoneyField.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { AccountSelect } from '../family/AccountSelect.tsx'
import s from '../family/family.module.css'

const cents = (n: number) => (n / 100).toFixed(2).replace('.', ',')

export function GoalForm({
  scope,
  goal,
  onClose,
}: {
  scope: Goal['scope']
  goal?: Goal | null
  onClose: () => void
}) {
  const t = useT()
  const refresh = useRefreshFamily()
  const [name, setName] = useState(goal?.name ?? '')
  const [target, setTarget] = useState(goal ? cents(goal.target) : '')
  const [dueDate, setDueDate] = useState(goal?.dueDate ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const amount = parseAmount(target, t.locale)
    if (!name.trim() || !amount) return setError(t('errors.required'))
    setBusy(true)
    try {
      if (goal) {
        await api(`/api/goals/${goal.id}`, { method: 'PATCH', json: { name: name.trim(), target: amount, dueDate: dueDate || null } })
      } else {
        await api('/api/goals', { json: { name: name.trim(), target: amount, scope, ...(dueDate ? { dueDate } : {}) } })
      }
      await refresh()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={goal ? t('goal.edit') : t('goal.new')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <Field label={t('goal.name')} placeholder={t('goal.namePlaceholder')} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <div className={s.row2}>
          <MoneyField label={t('goal.target')} value={target} onChange={(e) => setTarget(e.target.value)} />
          <Field label={t('goal.due')} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        {error ? <p role="alert" style={{ color: 'var(--negative)', fontSize: 'var(--text-sm)' }}>{error}</p> : null}
        <Button variant="primary" size="lg" block loading={busy}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}

// versare soldi nell'obiettivo o riprenderli: cambia solo l'endpoint e il testo
export function MoveSheet({
  goal,
  mode,
  onClose,
}: {
  goal: Pick<Goal, 'id' | 'name' | 'saved'> | null
  mode: 'contribute' | 'withdraw'
  onClose: () => void
}) {
  const t = useT()
  const refresh = useRefreshFamily()
  const [accountId, setAccountId] = useState<number | null>(null)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(() => crypto.randomUUID())

  useEffect(() => {
    setAttempt(crypto.randomUUID())
    setAmount(goal && mode === 'withdraw' ? cents(goal.saved) : '')
    setError(null)
  }, [goal, mode])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const value = parseAmount(amount, t.locale)
    if (!goal || !accountId || !value) return setError(t('errors.required'))
    setBusy(true)
    try {
      await api(`/api/goals/${goal.id}/${mode}`, { json: { id: attempt, accountId, amount: value } })
      await refresh()
      onClose()
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'insufficient' ? t('goal.insufficient') : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  const title = goal ? t(mode === 'contribute' ? 'goal.contributeTitle' : 'goal.withdrawTitle', { name: goal.name }) : ''
  return (
    <Sheet open={!!goal} onOpenChange={(o) => !o && onClose()} title={title}>
      <form className={s.form} onSubmit={submit} noValidate>
        <MoneyField label={t('quick.amount')} value={amount} onChange={(e) => setAmount(e.target.value)} error={error} autoFocus />
        <AccountSelect label={t((mode === 'contribute' ? 'goal.from' : 'goal.to') as Key)} value={accountId} onChange={setAccountId} personalOnly />
        <Button variant="primary" size="lg" block loading={busy}>
          {t(mode === 'contribute' ? 'goal.contribute' : 'goal.withdraw')}
        </Button>
      </form>
    </Sheet>
  )
}
