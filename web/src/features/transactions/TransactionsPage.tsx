import { useMemo, useState } from 'react'
import { todayLocal } from '@hearthmint/shared'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { TRANSACTION_LIMIT, useAccounts, useCategories, useTransactions, type Transaction } from '../../lib/queries.ts'
import { Card } from '../../ui/Card.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import { TransactionRow } from './TransactionRow.tsx'
import { TransactionSheet } from './TransactionSheet.tsx'
import s from './Transactions.module.css'

export function TransactionsPage() {
  const t = useT()
  const f = useFormat()
  const [month, setMonth] = useState(() => todayLocal().slice(0, 7))
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<Transaction | null>(null)
  const list = useTransactions(month, q.trim())
  const categories = useCategories()
  const accounts = useAccounts()
  const catMap = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, c])), [categories.data])
  const accMap = useMemo(() => new Map((accounts.data ?? []).map((a) => [a.id, a])), [accounts.data])

  const days = useMemo(() => {
    const groups = new Map<string, Transaction[]>()
    for (const tx of list.data ?? []) groups.set(tx.date, [...(groups.get(tx.date) ?? []), tx])
    return [...groups.entries()]
  }, [list.data])

  return (
    <>
      <PersonalHeader month={month} onMonth={setMonth} />
      <Card>
        <div className={s.toolbar}>
          <input
            className={s.search}
            type="search"
            placeholder={t('tx.search')}
            aria-label={t('tx.search')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {days.map(([date, txs]) => {
          const total = txs.reduce((sum, x) => sum + (x.kind === 'income' ? x.amount : x.kind === 'expense' ? -x.amount : 0), 0)
          return (
            <section key={date}>
              <div className={s.day}>
                <span>{f.day(date)}</span>
                <span className="num">{total ? f.money(total, { sign: true }) : ''}</span>
              </div>
              <ul className={s.list}>
                {txs.map((tx) => (
                  <TransactionRow key={tx.id} tx={tx} categories={catMap} accounts={accMap} onSelect={setSelected} />
                ))}
              </ul>
            </section>
          )
        })}
        {(list.data?.length ?? 0) >= TRANSACTION_LIMIT ? <p className={s.empty}>{t('tx.truncated', { n: TRANSACTION_LIMIT })}</p> : null}
        {!list.isLoading && !days.length ? <p className={s.empty}>{t('tx.empty')}</p> : null}
      </Card>
      <TransactionSheet tx={selected} onClose={() => setSelected(null)} />
    </>
  )
}
