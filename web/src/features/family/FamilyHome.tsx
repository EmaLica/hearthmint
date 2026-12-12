import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Plus } from 'lucide-react'
import { todayLocal } from '@hearthmint/shared'
import type { Me } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useAccounts, useDeadlines, useFamilySummary, useGoals } from '../../lib/queries.ts'
import { Card } from '../../ui/Card.tsx'
import { Button } from '../../ui/Button.tsx'
import { CategoryIcon } from '../../ui/CategoryIcon.tsx'
import { NewAccountSheet } from '../accounts/NewAccountSheet.tsx'
import { AccountSheet } from '../accounts/AccountSheet.tsx'
import type { Account } from '../../lib/queries.ts'
import { FamilyHeader } from './FamilyHeader.tsx'
import { SharedWealth } from './SharedWealth.tsx'
import { daysUntil, dueLabel, kindIcon } from './util.ts'
import s from './family.module.css'
import tx from '../transactions/Transactions.module.css'

export function FamilyHome({ me }: { me: Me }) {
  const t = useT()
  const f = useFormat()
  const [month, setMonth] = useState(() => todayLocal().slice(0, 7))
  const summary = useFamilySummary(month)
  const deadlines = useDeadlines()
  const goals = useGoals()
  const accounts = useAccounts()
  const [newAccount, setNewAccount] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const isAdmin = me.user.role === 'admin'

  const familyAccounts = useMemo(() => (accounts.data ?? []).filter((a) => a.scope === 'family' && !a.archived), [accounts.data])
  const data = summary.data
  const maxMember = Math.max(1, ...(data?.byMember ?? []).map((m) => m.amount))
  const upcoming = (deadlines.data ?? []).slice(0, 4)

  return (
    <>
      <FamilyHeader month={month} onMonth={setMonth} />
      <div className={s.grid}>
        <Card className={s.span4}>
          <span className={s.label}>{t('family.spent')}</span>
          <div className={`num ${s.big}`}>{f.money(data?.spent ?? 0)}</div>
          <span className={s.sub}>{f.month(month, 'long')}</span>
        </Card>
        <Card className={s.span4}>
          <span className={s.label}>{t('family.balance')}</span>
          <div className={`num ${s.big}`}>{f.money(data?.balance ?? 0)}</div>
          <span className={s.sub}>
            {familyAccounts.length
              ? familyAccounts.map((a, i) => (
                  <span key={a.id}>
                    {i ? ' · ' : ''}
                    {isAdmin ? (
                      <button type="button" className={s.linkish} onClick={() => setEditing(a)}>
                        {a.name}
                      </button>
                    ) : (
                      a.name
                    )}
                  </span>
                ))
              : t('family.noFamilyAccount')}
          </span>
        </Card>
        <Card className={s.span4}>
          <span className={s.label}>{t('family.upcoming')}</span>
          <div className={`num ${s.big}`}>{upcoming[0] ? f.money(upcoming[0].amount) : '—'}</div>
          <span className={s.sub}>
            {upcoming[0] ? `${upcoming[0].name} · ${t(...dueLabel(daysUntil(upcoming[0].dueDate)))}` : t('deadline.none').split('.')[0]}
          </span>
        </Card>

        <Card title={t('family.byMember')} className={s.span5}>
          {data?.byMember.length ? (
            <ul className={s.bars}>
              {data.byMember.map((m) => (
                <li key={m.userId}>
                  <div className={s.barHead}>
                    <span>
                      <i style={{ background: m.color }} />
                      {m.name}
                    </span>
                    <span className="num">{f.money(m.amount)}</span>
                  </div>
                  <div className={s.track}>
                    <div className={s.fill} style={{ width: `${(m.amount / maxMember) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('family.empty')}</p>
          )}
          {!familyAccounts.length ? (
            <Button size="sm" style={{ marginTop: 16 }} onClick={() => setNewAccount(true)}>
              <Plus size={14} />
              {t('family.addFamilyAccount')}
            </Button>
          ) : null}
        </Card>

        <Card
          title={t('family.deadlines')}
          action={
            <Link to="/home/deadlines" className="muted" style={{ fontSize: 13 }}>
              {t('dashboard.seeAll')}
            </Link>
          }
          className={s.span7}
        >
          {upcoming.length ? (
            <ul className={s.list}>
              {upcoming.map((d) => {
                const days = daysUntil(d.dueDate)
                return (
                  <li key={d.id}>
                    <CategoryIcon icon={kindIcon[d.kind]} color="var(--ember)" />
                    <span className={s.main}>
                      <strong>{d.name}</strong>
                      <span>{f.day(d.dueDate)}</span>
                    </span>
                    <span className={s.right}>
                      <span className={`num ${s.amount}`}>{f.money(d.amount)}</span>
                      <span className={`${s.pill} ${days < 0 ? s.late : days <= d.remindDays ? s.soon : ''}`}>
                        {t(...dueLabel(days))}
                      </span>
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="muted">{t('deadline.none')}</p>
          )}
        </Card>

        <Card title={t('family.feed')} className={s.span7}>
          {data?.feed.length ? (
            <ul className={tx.list}>
              {data.feed.map((i) => (
                <li key={i.id}>
                  <div className={tx.row} style={{ cursor: 'default' }}>
                    <CategoryIcon icon={i.categoryIcon ?? undefined} color={i.categoryColor ?? undefined} />
                    <span className={tx.text}>
                      <span className={tx.title}>{i.note ?? i.categoryName ?? t('tx.expense')}</span>
                      <span className={tx.sub}>
                        {[i.note ? i.categoryName : null, t('family.paidBy', { name: i.user.name }), i.accountName ?? t('family.personalMoney')]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span className={tx.right}>
                      <span className={`num ${tx.amount} ${i.kind === 'income' ? tx.in : ''}`}>
                        {f.money(i.kind === 'income' ? i.amount : -i.amount, { sign: true })}
                      </span>
                      <span className={tx.date}>{f.day(i.date)}</span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('family.empty')}</p>
          )}
        </Card>

        <Card
          title={t('family.goals')}
          action={
            <Link to="/home/goals" className="muted" style={{ fontSize: 13 }}>
              {t('dashboard.seeAll')}
            </Link>
          }
          className={s.span5}
        >
          {goals.data?.length ? (
            <ul className={s.bars}>
              {goals.data.map((g) => (
                <li key={g.id}>
                  <div className={s.barHead}>
                    <span>{g.name}</span>
                    <span className="num">
                      {f.compact(g.saved)} / {f.compact(g.target)}
                    </span>
                  </div>
                  <div className={s.track}>
                    <div className={`${s.fill} ${s.fillGoal}`} style={{ width: `${Math.min(100, (g.saved / g.target) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('goal.none')}</p>
          )}
        </Card>
        <SharedWealth className={s.span12} />
      </div>
      <NewAccountSheet open={newAccount} onOpenChange={setNewAccount} me={me} family />
      <AccountSheet account={editing} onClose={() => setEditing(null)} />
    </>
  )
}
