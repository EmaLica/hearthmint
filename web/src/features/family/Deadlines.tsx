import { useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { parseAmount, todayLocal } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useDeadlines, useMembers, useRefreshFamily, type Deadline } from '../../lib/queries.ts'
import { Card } from '../../ui/Card.tsx'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { CategoryIcon } from '../../ui/CategoryIcon.tsx'
import { FamilyHeader } from './FamilyHeader.tsx'
import { AccountSelect, AmountField } from './AccountSelect.tsx'
import { daysUntil, dueLabel, kindIcon } from './util.ts'
import s from './family.module.css'

const recurrences = ['none', 'monthly', 'quarterly', 'semiannual', 'annual'] as const
const kinds = ['car', 'home', 'tax', 'insurance', 'health', 'other'] as const

function NewDeadline({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT()
  const members = useMembers()
  const refresh = useRefreshFamily()
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [dueDate, setDueDate] = useState(todayLocal())
  const [recurrence, setRecurrence] = useState<(typeof recurrences)[number]>('annual')
  const [kind, setKind] = useState<(typeof kinds)[number]>('car')
  const [responsibleId, setResponsibleId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const cents = parseAmount(amount, t.locale)
    if (!name.trim() || !cents) return setError(t('errors.required'))
    setBusy(true)
    try {
      await api('/api/deadlines', { json: { name: name.trim(), amount: cents, dueDate, recurrence, kind, responsibleId } })
      await refresh()
      setName('')
      setAmount('')
      setError(null)
      onOpenChange(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('deadline.new')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <Field label={t('deadline.name')} placeholder={t('deadline.namePlaceholder')} value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus />
        <div className={s.row2}>
          <AmountField label={t('deadline.amount')} value={amount} onChange={setAmount} />
          <Field label={t('deadline.due')} type="date" value={dueDate} onChange={(e) => e.target.value && setDueDate(e.target.value)} />
        </div>
        <div className={s.row2}>
          <label className={s.selectField}>
            <span>{t('deadline.recurrence')}</span>
            <select className={s.select} value={recurrence} onChange={(e) => setRecurrence(e.target.value as typeof recurrence)}>
              {recurrences.map((r) => (
                <option key={r} value={r}>
                  {t(`deadline.rec.${r}` as Key)}
                </option>
              ))}
            </select>
          </label>
          <label className={s.selectField}>
            <span>{t('deadline.kind')}</span>
            <select className={s.select} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {t(`deadline.kind.${k}` as Key)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={s.selectField}>
          <span>{t('deadline.responsible')}</span>
          <select className={s.select} value={responsibleId ?? ''} onChange={(e) => setResponsibleId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{t('deadline.nobody')}</option>
            {(members.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <Button variant="primary" size="lg" block loading={busy}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}

function PayDeadline({ deadline, onClose }: { deadline: Deadline | null; onClose: () => void }) {
  const t = useT()
  const f = useFormat()
  const refresh = useRefreshFamily()
  const [accountId, setAccountId] = useState<number | null>(null)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)

  async function pay() {
    if (!deadline || !accountId) return
    setBusy(true)
    try {
      const cents = amount.trim() ? parseAmount(amount, t.locale) : null
      await api(`/api/deadlines/${deadline.id}/pay`, { json: { accountId, dueDate: deadline.dueDate, ...(cents ? { amount: cents } : {}) } })
      await refresh()
      setAmount('')
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={!!deadline} onOpenChange={(o) => !o && onClose()} title={deadline ? t('deadline.payTitle', { name: deadline.name }) : ''}>
      <div className={s.form}>
        <AccountSelect label={t('deadline.from')} value={accountId} onChange={setAccountId} />
        <AmountField label={`${t('quick.amount')} · ${deadline ? f.money(deadline.amount) : ''}`} value={amount} onChange={setAmount} />
        <Button variant="primary" size="lg" block loading={busy} onClick={pay}>
          {t('deadline.pay')}
        </Button>
      </div>
    </Sheet>
  )
}

export function DeadlinesPage() {
  const t = useT()
  const f = useFormat()
  const deadlines = useDeadlines()
  const members = useMembers()
  const refresh = useRefreshFamily()
  const [adding, setAdding] = useState(false)
  const [paying, setPaying] = useState<Deadline | null>(null)
  const memberName = new Map((members.data ?? []).map((m) => [m.id, m.name]))

  const groups = new Map<string, Deadline[]>()
  for (const d of deadlines.data ?? []) groups.set(d.dueDate.slice(0, 7), [...(groups.get(d.dueDate.slice(0, 7)) ?? []), d])

  return (
    <>
      <FamilyHeader />
      <Card>
        <div className={s.toolbar}>
          <span className={s.label}>{t('family.deadlines')}</span>
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus size={14} />
            {t('deadline.new')}
          </Button>
        </div>
        {[...groups.entries()].map(([month, list]) => (
          <section key={month}>
            <div className={s.month}>{f.month(month, 'long')}</div>
            <ul className={s.list}>
              {list.map((d) => {
                const days = daysUntil(d.dueDate)
                return (
                  <li key={d.id}>
                    <CategoryIcon icon={kindIcon[d.kind]} color="var(--ember)" />
                    <span className={s.main}>
                      <strong>{d.name}</strong>
                      <span>
                        {[f.day(d.dueDate), t(`deadline.rec.${d.recurrence}` as Key), d.responsibleId ? memberName.get(d.responsibleId) : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span className={s.right}>
                      <span className={`num ${s.amount}`}>{f.money(d.amount)}</span>
                      <span className={`${s.pill} ${days < 0 ? s.late : days <= d.remindDays ? s.soon : ''}`}>
                        {t(...dueLabel(days))}
                      </span>
                    </span>
                    <span className={s.actions}>
                      <Button size="sm" variant="secondary" onClick={() => setPaying(d)}>
                        {t('deadline.pay')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={t('deadline.delete')}
                        onClick={async () => {
                          await api(`/api/deadlines/${d.id}`, { method: 'DELETE' })
                          await refresh()
                        }}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        {deadlines.isSuccess && !deadlines.data.length ? <p className={s.empty}>{t('deadline.none')}</p> : null}
      </Card>
      <NewDeadline open={adding} onOpenChange={setAdding} />
      <PayDeadline deadline={paying} onClose={() => setPaying(null)} />
    </>
  )
}
