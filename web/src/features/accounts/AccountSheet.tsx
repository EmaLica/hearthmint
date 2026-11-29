import { useEffect, useState, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { api } from '../../lib/api.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useInvalidateMoney, type Account } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import s from './Accounts.module.css'

export function AccountSheet({ account, onClose }: { account: Account | null; onClose: () => void }) {
  const t = useT()
  const refresh = useInvalidateMoney()
  const [name, setName] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setName(account?.name ?? '')
    setConfirm(false)
  }, [account])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!account || !name.trim()) return
    setBusy(true)
    try {
      await api(`/api/accounts/${account.id}`, { method: 'PATCH', json: { name: name.trim() } })
      await refresh()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!account) return
    setBusy(true)
    try {
      await api(`/api/accounts/${account.id}`, { method: 'DELETE' })
      await refresh()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const shared = (account?.owners.length ?? 0) > 1

  return (
    <Sheet open={!!account} onOpenChange={(o) => !o && onClose()} title={t('accounts.edit')}>
      <form className={s.form} onSubmit={save}>
        <Field label={t('accounts.name')} value={name} onChange={(e) => setName(e.target.value)} />
        <Button variant="primary" size="lg" block loading={busy} disabled={!name.trim()}>
          {t('common.save')}
        </Button>
      </form>
      <div className={s.danger}>
        <p>{shared ? t('accounts.leaveHint') : t('accounts.deleteHint')}</p>
        {confirm ? (
          <div className={s.dangerRow}>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={remove}>
              {t('accounts.deleteConfirm')}
            </Button>
          </div>
        ) : (
          <Button variant="danger" block onClick={() => setConfirm(true)}>
            <Trash2 size={15} />
            {t('accounts.delete')}
          </Button>
        )}
      </div>
    </Sheet>
  )
}
