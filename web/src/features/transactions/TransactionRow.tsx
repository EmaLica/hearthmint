import type { Account, Category, Transaction } from '../../lib/queries.ts'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { CategoryIcon } from '../../ui/CategoryIcon.tsx'
import s from './Transactions.module.css'

export function TransactionRow({
  tx,
  categories,
  accounts,
  showDate,
  onSelect,
}: {
  tx: Transaction
  categories: Map<number, Category>
  accounts: Map<number, Account>
  showDate?: boolean
  onSelect?: (tx: Transaction) => void
}) {
  const t = useT()
  const f = useFormat()
  const cat = tx.categoryId ? categories.get(tx.categoryId) : undefined
  const account = accounts.get(tx.accountId)
  const title =
    tx.kind === 'transfer'
      ? t('tx.transfer')
      : (tx.note ?? cat?.name ?? t(tx.kind === 'income' ? 'tx.income' : 'tx.expense'))
  const sub =
    tx.kind === 'transfer'
      ? `${account?.name ?? ''} → ${accounts.get(tx.transferAccountId ?? 0)?.name ?? ''}`
      : [tx.note ? cat?.name : null, account?.name].filter(Boolean).join(' · ')
  const sign = tx.kind === 'income' ? 1 : tx.kind === 'expense' ? -1 : 0

  return (
    <li>
      <button type="button" className={s.row} onClick={() => onSelect?.(tx)}>
        <CategoryIcon icon={tx.kind === 'transfer' ? 'transfer' : cat?.icon} color={cat?.color} />
        <span className={s.text}>
          <span className={s.title}>{title}</span>
          <span className={s.sub}>{sub}</span>
        </span>
        <span className={s.right}>
          <span className={`num ${s.amount} ${sign > 0 ? s.in : ''}`}>
            {sign === 0 ? f.money(tx.amount) : f.money(sign * tx.amount, { sign: true })}
          </span>
          {showDate ? <span className={s.date}>{f.day(tx.date)}</span> : null}
        </span>
      </button>
    </li>
  )
}
