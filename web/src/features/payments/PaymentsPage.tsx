import { useState, type ReactNode } from 'react'
import { Check, Plus } from 'lucide-react'
import { api } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { usePaidHistory, usePayments, useRefreshPayments, useWealth, type Asset, type PersonalPayment } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { ConfirmSheet } from '../../ui/ConfirmSheet.tsx'
import { ErrorState } from '../../ui/ErrorState.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import { AssetSheet } from '../wealth/WealthPage.tsx'
import { daysToDue } from './due.ts'
import { PayForm } from './PayForm.tsx'
import { PaymentForm } from './PaymentForm.tsx'
import s from './Payments.module.css'

function Row({ name, sub, late, amount, onOpen, onPay }: {
  name: string
  sub: string
  late?: boolean
  amount: number
  onOpen: () => void
  onPay: () => void
}) {
  const t = useT()
  const f = useFormat()
  return (
    <li>
      <button type="button" className={s.open} onClick={onOpen}>
        <span className={s.name}>
          <strong>{name}</strong>
          <span className={late ? s.late : ''}>{sub}</span>
        </span>
        <span className={`num ${s.amount}`}>{f.money(amount)}</span>
      </button>
      <Button size="sm" variant="primary" aria-label={t('payment.payName', { name })} onClick={onPay}>{t('payment.pay')}</Button>
    </li>
  )
}

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className={s.group}>
      <h3>{title}</h3>
      {hint ? <p className={s.hint}>{hint}</p> : null}
      <ul className={s.list}>{children}</ul>
    </section>
  )
}

export function PaymentsPage() {
  const t = useT()
  const f = useFormat()
  const payments = usePayments()
  const wealth = useWealth()
  const paid = usePaidHistory()
  const refresh = useRefreshPayments()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<PersonalPayment | null>(null)
  const [editingDebt, setEditingDebt] = useState<Asset | null>(null)
  const [paying, setPaying] = useState<{ payment?: PersonalPayment; debt?: Asset } | null>(null)
  const [archiving, setArchiving] = useState<PersonalPayment | null>(null)
  const [busy, setBusy] = useState(false)

  const open = (payments.data ?? []).filter((p) => p.status === 'pending')
  const oneOff = open.filter((p) => p.recurrence === 'none')
  const recurring = open.filter((p) => p.recurrence !== 'none')
  const debts = (wealth.data?.assets ?? []).filter((a) => a.debt)
  const history = paid.data ?? []
  const loading = payments.isLoading || wealth.isLoading

  const when = (date: string) => {
    const days = daysToDue(date)
    return days < 0 ? t('payment.overdue', { n: -days }) : days === 0 ? t('payment.dueToday') : t('payment.dueOn', { date: f.day(date) })
  }

  async function archive(payment: PersonalPayment) {
    setBusy(true)
    try {
      await api(`/api/payments/${payment.id}`, { method: 'DELETE' })
      await refresh()
      setArchiving(null)
    } finally {
      setBusy(false)
    }
  }

  const row = (p: PersonalPayment) => (
    <Row
      key={p.id}
      name={p.name}
      sub={p.recurrence === 'none' ? when(p.dueDate) : `${t(`payment.rec.${p.recurrence}` as Key)} · ${when(p.dueDate)}`}
      late={daysToDue(p.dueDate) < 0}
      amount={p.occurrenceAmount}
      onOpen={() => setEditing(p)}
      onPay={() => setPaying({ payment: p })}
    />
  )

  return (
    <>
      <PersonalHeader />
      <div className={s.page}>
        <Card
          title={t('payment.toPay')}
          action={<Button size="sm" onClick={() => setAdding(true)}><Plus size={14} />{t('payment.new')}</Button>}
        >
          {loading ? <p className={s.empty}>{t('common.loading')}</p> : null}
          {payments.isError || wealth.isError ? (
            <ErrorState onRetry={() => void Promise.all([payments.refetch(), wealth.refetch()])} />
          ) : null}
          {oneOff.length ? <Group title={t('payment.withDate')}>{oneOff.map(row)}</Group> : null}
          {debts.length ? (
            <Group title={t('wealth.debts')} hint={t('payment.debtsHint')}>
              {debts.map((d) => (
                <Row
                  key={d.id}
                  name={d.name}
                  sub={t(`wealth.kind.${d.kind}` as Key)}
                  amount={d.value}
                  onOpen={() => setEditingDebt(d)}
                  onPay={() => setPaying({ debt: d })}
                />
              ))}
            </Group>
          ) : null}
          {recurring.length ? <Group title={t('payment.tabRecurring')}>{recurring.map(row)}</Group> : null}
          {payments.isSuccess && wealth.isSuccess && !open.length && !debts.length ? <p className={s.empty}>{t('payment.none')}</p> : null}
        </Card>

        {history.length ? (
          <Card title={t('payment.recentlyPaid')}>
            <ul className={s.list}>
              {history.map((h) => (
                <li key={h.id}>
                  <Check size={16} className={s.paid} aria-hidden />
                  <span className={s.name}>
                    <strong>{h.name}</strong>
                    <span>{t('payment.paidOnDate', { date: f.day(h.date) })}</span>
                  </span>
                  <span className={`num ${s.amount}`}>{f.money(h.amount)}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>

      {adding ? <PaymentForm onClose={() => setAdding(false)} /> : null}
      {editing ? (
        <PaymentForm
          payment={editing}
          onClose={() => setEditing(null)}
          onArchive={() => {
            setArchiving(editing)
            setEditing(null)
          }}
        />
      ) : null}
      {editingDebt ? <AssetSheet asset={editingDebt} onClose={() => setEditingDebt(null)} /> : null}
      {paying ? <PayForm {...paying} onClose={() => setPaying(null)} /> : null}
      <ConfirmSheet
        open={!!archiving}
        title={archiving ? t('payment.archiveConfirm', { name: archiving.name }) : ''}
        confirmLabel={t('payment.archive')}
        busy={busy}
        onConfirm={() => archiving && archive(archiving)}
        onClose={() => setArchiving(null)}
      />
    </>
  )
}
