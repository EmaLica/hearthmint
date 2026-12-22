import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api.ts'
import { useT } from '../../lib/i18n/index.ts'
import { Button } from '../../ui/Button.tsx'
import s from './Security.module.css'

export function SecurityNotice() {
  const t = useT()
  const qc = useQueryClient()
  const notices = useQuery({ queryKey: ['security', 'notices'], queryFn: () => api<string[]>('/api/security/notices') })
  const kinds = Array.isArray(notices.data) ? notices.data : []
  if (!kinds.length) return null
  const changed = kinds.includes('password_reset')

  async function dismiss(cancel: boolean) {
    try {
      if (cancel) await api('/api/security/reset-link', { method: 'DELETE' })
      await api('/api/security/notices/seen', { method: 'POST' })
    } catch {
      // resta visibile, si riprova
    }
    await qc.invalidateQueries({ queryKey: ['security'] })
  }

  return (
    <div className={s.notice} role="alert">
      <p>{t(changed ? 'security.noticeReset' : 'security.noticeLink')}</p>
      <div className={s.actions}>
        {changed ? null : (
          <Button size="sm" variant="primary" onClick={() => void dismiss(true)}>
            {t('security.cancelLink')}
          </Button>
        )}
        <Button size="sm" onClick={() => void dismiss(false)}>
          {t('security.seen')}
        </Button>
      </div>
    </div>
  )
}
