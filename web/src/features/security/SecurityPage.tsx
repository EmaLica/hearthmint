import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useRelative } from '../../lib/relative.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { ErrorState } from '../../ui/ErrorState.tsx'
import { Field } from '../../ui/Field.tsx'
import { deviceName } from './device.ts'
import { ProofSheet } from './ProofSheet.tsx'
import { TwoFactorCard } from './TwoFactor.tsx'
import s from './Security.module.css'

type Info = {
  twoFactor: boolean
  codesLeft: number
  sessions: { id: number; current: boolean; lastSeenAt: string; userAgent: string | null }[]
  events: { id: number; kind: string; createdAt: string; ip: string | null; userAgent: string | null }[]
}

const worrying = new Set(['login_failed', 'code_failed', 'reset_link', 'password_reset', 'totp_off'])

function PasswordCard({ onChange }: { onChange: () => unknown }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [next, setNext] = useState('')
  const [done, setDone] = useState(false)
  return (
    <Card title={t('security.password')}>
      <div className={s.actions}>
        <Button
          size="sm"
          onClick={() => {
            setNext('')
            setDone(false)
            setOpen(true)
          }}
        >
          {t('security.changePassword')}
        </Button>
        {done ? <span className={s.sub} role="status">{t('security.passwordChanged')}</span> : null}
      </div>
      {open ? (
        <ProofSheet
          title={t('security.changePassword')}
          body={t('security.passwordBody')}
          submitLabel={t('common.save')}
          check={() => (next.length < 10 ? t('errors.password') : null)}
          onSubmit={async (proof) => {
            await api('/api/security/password', { json: { ...proof, newPassword: next } })
            setDone(true)
            await onChange()
          }}
          onClose={() => setOpen(false)}
        >
          <Field
            label={t('recover.newPassword')}
            hint={t('onboarding.passwordHint')}
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </ProofSheet>
      ) : null}
    </Card>
  )
}

export function SecurityPage() {
  const t = useT()
  const rel = useRelative()
  const qc = useQueryClient()
  const info = useQuery({ queryKey: ['security'], queryFn: () => api<Info>('/api/security') })
  const [failed, setFailed] = useState(false)
  const reload = () => qc.invalidateQueries({ queryKey: ['security'] })

  async function end(path: string) {
    setFailed(false)
    await api(path, { method: 'DELETE' }).catch(() => setFailed(true))
    await reload()
  }

  if (info.isError) return <ErrorState onRetry={() => void info.refetch()} />
  if (!info.data) return null
  const { sessions, events, twoFactor, codesLeft } = info.data

  return (
    <div className={s.page}>
      <h1>{t('security.title')}</h1>
      <TwoFactorCard on={twoFactor} codesLeft={codesLeft} onChange={reload} />
      <PasswordCard onChange={reload} />

      <Card title={t('security.devices')}>
        <ul className={s.list}>
          {sessions.map((d) => (
            <li key={d.id}>
              <span>
                <strong>{deviceName(d.userAgent) ?? t('security.unknownDevice')}</strong>
                <span className={s.sub}>{d.current ? t('security.thisDevice') : rel(d.lastSeenAt)}</span>
              </span>
              {d.current ? null : (
                <Button size="sm" variant="ghost" onClick={() => void end(`/api/security/sessions/${d.id}`)}>
                  {t('security.end')}
                </Button>
              )}
            </li>
          ))}
        </ul>
        {sessions.length > 2 ? (
          <Button size="sm" onClick={() => void end('/api/security/sessions')}>
            {t('security.endOthers')}
          </Button>
        ) : null}
        {failed ? <p className={s.error} role="alert">{t('common.error')}</p> : null}
      </Card>

      <Card title={t('security.activity')}>
        {events.length ? (
          <ul className={s.list}>
            {events.map((e) => (
              <li key={e.id}>
                <span>
                  <strong className={worrying.has(e.kind) ? s.worrying : ''}>{t(`security.event.${e.kind}` as Key)}</strong>
                  <span className={s.sub}>
                    {[deviceName(e.userAgent), e.ip === 'local' ? t('security.local') : e.ip].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <time className={s.sub} dateTime={e.createdAt} title={new Date(e.createdAt).toLocaleString(t.locale)}>
                  {rel(e.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.sub}>{t('security.noActivity')}</p>
        )}
      </Card>
    </div>
  )
}
