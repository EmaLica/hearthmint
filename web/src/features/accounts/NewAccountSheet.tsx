import { useState, type FormEvent } from 'react'
import { parseAmount, accountKinds, type AccountKind } from '@hearthmint/shared'
import type { Me } from '../../lib/api.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useCreateAccount, useMembers } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import s from './Accounts.module.css'

export function NewAccountSheet({
  open,
  onOpenChange,
  me,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  me: Me
}) {
  const t = useT()
  const members = useMembers()
  const create = useCreateAccount()
  const [name, setName] = useState('')
  const [kind, setKind] = useState<AccountKind>('checking')
  const [balance, setBalance] = useState('')
  const [owners, setOwners] = useState<number[]>([])
  const [error, setError] = useState<string | null>(null)

  const others = (members.data ?? []).filter((m) => m.id !== me.user.id)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError(t('errors.required'))
    const opening = balance.trim() ? parseAmount(balance, t.locale) : 0
    if (opening === null) return setError(null)
    await create.mutateAsync({ name: name.trim(), kind, openingBalance: opening, ownerIds: owners })
    setName('')
    setBalance('')
    setOwners([])
    onOpenChange(false)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('accounts.new')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <Field label={t('accounts.name')} value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus />
        <div className={s.kinds} role="radiogroup" aria-label={t('accounts.kind')}>
          {accountKinds.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              className={s.kind}
              onClick={() => setKind(k)}
            >
              {t(`accounts.kind.${k}` as Key)}
            </button>
          ))}
        </div>
        <Field
          label={t('accounts.opening')}
          inputMode="decimal"
          placeholder="0,00"
          value={balance}
          onChange={(e) => setBalance(e.target.value)}
          className="num"
        />
        {others.length ? (
          <div className={s.owners}>
            <span>{t('accounts.sharedWith')}</span>
            <div>
              {others.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={owners.includes(m.id)}
                  className={s.owner}
                  onClick={() =>
                    setOwners((o) => (o.includes(m.id) ? o.filter((x) => x !== m.id) : [...o, m.id]))
                  }
                >
                  <i style={{ background: m.color }} />
                  {m.name}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <Button variant="primary" size="lg" block loading={create.isPending}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}
