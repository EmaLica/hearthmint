import { useState } from 'react'
import { Banknote, Landmark, LineChart, PiggyBank, Plus, Wallet } from 'lucide-react'
import type { Me } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useAccounts, useGoals, useMembers } from '../../lib/queries.ts'
import { Card } from '../../ui/Card.tsx'
import { Button } from '../../ui/Button.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import { NewAccountSheet } from './NewAccountSheet.tsx'
import { AccountSheet } from './AccountSheet.tsx'
import type { Account } from '../../lib/queries.ts'
import s from './Accounts.module.css'

const kindIcon = { cash: Banknote, checking: Landmark, savings: PiggyBank, investment: LineChart, other: Wallet }

export function AccountsPage({ me }: { me: Me }) {
  const t = useT()
  const f = useFormat()
  const accounts = useAccounts()
  const members = useMembers()
  const goals = useGoals('personal')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const memberMap = new Map((members.data ?? []).map((m) => [m.id, m]))
  const active = (accounts.data ?? []).filter((a) => !a.archived && a.scope === 'personal')
  const total = active.reduce((sum, a) => sum + a.balance, 0)
  const inGoals = (goals.data ?? []).reduce((sum, g) => sum + g.saved, 0)

  return (
    <>
      <PersonalHeader />
      <div className={s.page}>
        <Card
          title={t('accounts.title')}
          action={
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus size={14} />
              {t('accounts.new')}
            </Button>
          }
        >
          <ul className={s.list}>
            {active.map((a) => {
              const Icon = kindIcon[a.kind]
              const shared = a.owners.filter((o) => o !== me.user.id)
              return (
                <li key={a.id}>
                  <button type="button" className={s.rowButton} onClick={() => setEditing(a)}>
                  <span className={s.badge}>
                    <Icon size={17} strokeWidth={1.75} />
                  </span>
                  <span className={s.name}>
                    {a.name}
                    <span>{t(`accounts.kind.${a.kind}` as Key)}</span>
                  </span>
                  {shared.length ? (
                    <span className={s.ownersRow} title={shared.map((o) => memberMap.get(o)?.name).join(', ')}>
                      {shared.map((o) => (
                        <i key={o} style={{ background: memberMap.get(o)?.color }} />
                      ))}
                    </span>
                  ) : null}
                  <span className={`num ${s.balance} ${a.balance < 0 ? s.negative : ''}`}>{f.money(a.balance)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </Card>
        <Card title={t('accounts.total')}>
          <div className={`num ${s.total}`}>{f.money(total)}</div>
          {inGoals > 0 ? <p className={s.note}>{t('accounts.inGoals', { amount: f.money(inGoals) })}</p> : null}
        </Card>
      </div>
      <NewAccountSheet open={open} onOpenChange={setOpen} me={me} />
      <AccountSheet account={editing} onClose={() => setEditing(null)} />
    </>
  )
}
