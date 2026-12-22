import { useState, type FormEvent } from 'react'
import { addDays, parseAmount, todayLocal } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useRefreshWishes, type Wish } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { MoneyField } from '../../ui/MoneyField.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { cents } from './draft.ts'
import s from './Wishes.module.css'

export function PauseSheet({ wish, proposed = false, onClose }: { wish: Wish; proposed?: boolean; onClose: () => void }) {
  const t = useT()
  const refresh = useRefreshWishes()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  async function pause(days: number | null) {
    setBusy(true)
    setError(false)
    try {
      await api(`/api/wishes/${wish.id}`, {
        method: 'PATCH',
        json: { status: 'paused', pauseUntil: days ? addDays(todayLocal(), days) : null },
      })
      await refresh()
      onClose()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t('wish.pauseTitle')}>
      <div className={s.form}>
        <p>{t(proposed ? 'wish.pauseProposal' : 'wish.pauseBody', { name: wish.name })}</p>
        <div className={s.three}>
          {[7, 14, 30].map((n) => (
            <Button key={n} disabled={busy} onClick={() => pause(n)}>
              {t('wish.days', { n })}
            </Button>
          ))}
        </div>
        {proposed ? (
          <Button variant="ghost" onClick={onClose}>
            {t('wish.pauseNo')}
          </Button>
        ) : (
          <Button variant="ghost" disabled={busy} onClick={() => pause(null)}>
            {t('wish.pauseOpen')}
          </Button>
        )}
        {error ? <p className={s.error} role="alert">{t('common.error')}</p> : null}
      </div>
    </Sheet>
  )
}

export function ThresholdSheet({ value: current, onClose }: { value: number | null; onClose: () => void }) {
  const t = useT()
  const refresh = useRefreshWishes()
  const [value, setValue] = useState(cents(current))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const pauseOver = value.trim() ? parseAmount(value, t.locale) : null
    if (value.trim() && !pauseOver) return setError(t('errors.amount'))
    setBusy(true)
    try {
      await api('/api/wishes/settings', { method: 'PUT', json: { pauseOver } })
      await refresh()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t('wish.pauseTitle')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <MoneyField
          label={t('wish.pauseOver')}
          hint={t('wish.pauseOverHint')}
          value={value}
          error={error}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
        <Button variant="primary" size="lg" block loading={busy}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}
