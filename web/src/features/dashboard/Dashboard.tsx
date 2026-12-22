import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ArrowDownRight, ArrowUpRight, Plus } from 'lucide-react'
import { todayLocal } from '@hearthmint/shared'
import type { Me } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useAccounts, useCategories, useSummary } from '../../lib/queries.ts'
import { AreaChart } from '../../charts/AreaChart.tsx'
import { PairBars } from '../../charts/PairBars.tsx'
import { Card } from '../../ui/Card.tsx'
import { Button } from '../../ui/Button.tsx'
import { ErrorState } from '../../ui/ErrorState.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import { TransactionRow } from '../transactions/TransactionRow.tsx'
import { NewAccountSheet } from '../accounts/NewAccountSheet.tsx'
import { BudgetWidget, GoalsWidget, PaymentsWidget, WishWidget } from './Widgets.tsx'
import tx from '../transactions/Transactions.module.css'
import s from './Dashboard.module.css'

export function Dashboard({ me }: { me: Me }) {
  const t = useT()
  const f = useFormat()
  const [month, setMonth] = useState(() => todayLocal().slice(0, 7))
  const summary = useSummary(month)
  const accounts = useAccounts()
  const categories = useCategories()
  const [newAccount, setNewAccount] = useState(false)

  const catMap = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, c])), [categories.data])
  const accMap = useMemo(() => new Map((accounts.data ?? []).map((a) => [a.id, a])), [accounts.data])

  if (summary.isLoading || accounts.isLoading) return <div className={s.skeleton} />

  if (summary.isError || accounts.isError) {
    return (
      <>
        <PersonalHeader />
        <ErrorState onRetry={() => void Promise.all([summary.refetch(), accounts.refetch()])} />
      </>
    )
  }

  if (!accounts.data?.length) {
    return (
      <>
        <PersonalHeader />
        <div className={s.empty}>
          <h1>{t('dashboard.emptyTitle')}</h1>
          <p>{t('dashboard.emptyBody')}</p>
          <Button variant="primary" size="lg" onClick={() => setNewAccount(true)}>
            <Plus size={16} />
            {t('dashboard.addAccount')}
          </Button>
        </div>
        <NewAccountSheet open={newAccount} onOpenChange={setNewAccount} me={me} />
      </>
    )
  }

  const data = summary.data!
  const series = data.netWorth.series
  const prev = series.at(-2)?.value ?? 0
  const delta = data.netWorth.current - prev
  const deltaPct = prev ? (delta / Math.abs(prev)) * 100 : 0
  const maxCat = Math.max(1, ...data.byCategory.map((c) => c.amount))

  return (
    <>
      <PersonalHeader month={month} onMonth={setMonth} />

      <div className={s.grid}>
        <Card className={s.hero}>
          <div className={s.heroTop}>
            <span className={s.label}>{t('dashboard.netWorth')}</span>
            <span className={`${s.delta} ${delta < 0 ? s.down : ''}`}>
              {delta < 0 ? <ArrowDownRight size={14} /> : <ArrowUpRight size={14} />}
              <span className="num">
                {f.money(delta, { sign: true })}
                {prev ? ` · ${Math.abs(deltaPct).toFixed(1)}%` : ''}
              </span>
              <span className={s.deltaHint}>{t('dashboard.vsLastMonth')}</span>
            </span>
          </div>
          <div className={`num ${s.big}`}>{f.money(data.netWorth.current)}</div>
          {data.netWorth.parts.assets !== 0 ? (
            <p className={s.parts}>
              {t('dashboard.parts', { accounts: f.money(data.netWorth.parts.accounts), assets: f.money(data.netWorth.parts.assets) })}
            </p>
          ) : null}
          <AreaChart
            data={series.map((p) => ({ label: f.month(p.month), value: p.value }))}
            format={(v) => f.money(v)}
            formatAxis={f.compact}
            height={170}
            ariaLabel={t('dashboard.netWorth')}
          />
        </Card>

        <div className={s.stats}>
          <Card className={s.stat}>
            <span className={s.label}>{t('dashboard.income')}</span>
            <span className={`num ${s.statValue}`}>{f.money(data.income)}</span>
          </Card>
          <Card className={s.stat}>
            <span className={s.label}>{t('dashboard.expense')}</span>
            <span className={`num ${s.statValue}`}>{f.money(data.expense)}</span>
          </Card>
          <Card className={s.stat}>
            <span className={s.label}>{t('dashboard.net')}</span>
            <span className={`num ${s.statValue} ${data.net >= 0 ? s.pos : s.neg}`}>
              {f.money(data.net, { sign: true })}
            </span>
          </Card>
        </div>

        <Card title={t('dashboard.byCategory')} className={s.cats}>
          {data.byCategory.length ? (
            <ul className={s.catList}>
              {data.byCategory.slice(0, 7).map((c) => (
                <li key={c.categoryId}>
                  <div className={s.catHead}>
                    <span>
                      <i style={{ background: c.color }} />
                      {c.name}
                    </span>
                    <span className="num">{f.money(c.amount)}</span>
                  </div>
                  <div className={s.track}>
                    <div className={s.fill} style={{ width: `${(c.amount / maxCat) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('dashboard.noExpenses')}</p>
          )}
        </Card>

        <Card
          title={t('dashboard.recent')}
          action={
            <Link to="/transactions" className={s.more}>
              {t('dashboard.seeAll')}
            </Link>
          }
          className={s.recent}
        >
          <ul className={tx.list}>
            {data.recent.map((r) => (
              <TransactionRow key={r.id} tx={r} categories={catMap} accounts={accMap} showDate />
            ))}
          </ul>
          {!data.recent.length ? <p className="muted">{t('tx.empty')}</p> : null}
        </Card>

        <BudgetWidget month={month} />
        <PaymentsWidget />
        <GoalsWidget />
        <WishWidget />

        <Card title={t('dashboard.cashflow')} className={s.flow}>
          <PairBars
            data={data.cashflow.map((c) => ({ label: f.month(c.month), a: c.income, b: c.expense }))}
            labels={[t('dashboard.income'), t('dashboard.expense')]}
            format={(v) => f.money(v)}
            formatAxis={f.compact}
            ariaLabel={t('dashboard.cashflow')}
          />
        </Card>
      </div>
    </>
  )
}
