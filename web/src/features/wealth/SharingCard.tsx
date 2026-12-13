import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useSharing, type ShareMode } from '../../lib/queries.ts'
import { Card } from '../../ui/Card.tsx'
import { Segmented } from '../../ui/Field.tsx'
import s from './Wealth.module.css'

const modes: ShareMode[] = ['none', 'total', 'detail']

export function SharingCard() {
  const t = useT()
  const qc = useQueryClient()
  const sharing = useSharing()
  const change = useMutation({
    mutationFn: (mode: ShareMode) => api<{ mode: ShareMode }>('/api/wealth/sharing', { method: 'PUT', json: { mode } }),
    onSuccess: (data) => qc.setQueryData(['wealth', 'sharing'], data),
  })
  const mode = change.variables ?? sharing.data?.mode ?? 'none'

  return (
    <Card title={t('sharing.title')}>
      <Segmented
        label={t('sharing.title')}
        hideLabel
        value={mode}
        onChange={(m) => change.mutate(m)}
        options={modes.map((m) => ({ value: m, label: t(`sharing.${m}` as Key) }))}
      />
      <p className={s.sub} style={{ marginTop: 'var(--space-3)' }}>
        {t(`sharing.${mode}Hint` as Key)}
      </p>
      {change.isError ? (
        <p role="alert" className={s.sub} style={{ color: 'var(--negative)' }}>
          {t('common.error')}
        </p>
      ) : null}
    </Card>
  )
}
