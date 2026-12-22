import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { usePayments, useWealth } from '../../lib/queries.ts'
import { sameThing } from './similar.ts'
import s from './Payments.module.css'

export function AlreadyThere({ name }: { name: string }) {
  const t = useT()
  const f = useFormat()
  const payments = usePayments().data ?? []
  const debts = (useWealth().data?.assets ?? []).filter((a) => a.debt)
  const match = [
    ...payments.map((p) => ({ name: p.name, amount: p.occurrenceAmount })),
    ...debts.map((d) => ({ name: d.name, amount: d.value })),
  ].find((x) => sameThing(x.name, name))
  if (!match) return null
  return (
    <p className={s.already} role="status">
      {t('payment.already', { name: match.name, amount: f.money(match.amount) })}
    </p>
  )
}
