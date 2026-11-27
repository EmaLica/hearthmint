import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { api, ApiError, type User } from '../../lib/api.ts'
import { useT } from '../../lib/i18n/index.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { RecoveryCode } from '../onboarding/Onboarding.tsx'
import { AuthLayout } from './AuthLayout.tsx'
import s from './forms.module.css'
import o from '../onboarding/Onboarding.module.css'

export function Invite({ onDone }: { onDone: (u: User) => void }) {
  const t = useT()
  const { token = '' } = useParams()
  const invite = useQuery({
    queryKey: ['invite', token],
    queryFn: () => api<{ name: string; householdName: string }>(`/api/invites/${token}`),
    retry: false,
  })
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<{ user: User; recoveryCode: string } | null>(null)
  const [saved, setSaved] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) errs.username = t('errors.username')
    if (password.length < 10) errs.password = t('errors.password')
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      setCreated(await api(`/api/invites/${token}/accept`, { json: { username, password } }))
    } catch (err) {
      setErrors(
        err instanceof ApiError && err.status === 409
          ? { username: t('invite.usernameTaken') }
          : { password: t('common.error') },
      )
    } finally {
      setBusy(false)
    }
  }

  if (invite.isLoading) return <AuthLayout>{t('common.loading')}</AuthLayout>
  if (invite.isError || !invite.data) {
    return (
      <AuthLayout>
        <p className={s.notice}>{t('invite.invalid')}</p>
      </AuthLayout>
    )
  }

  if (created) {
    return (
      <AuthLayout step={2} total={2}>
        <h1>{t('onboarding.recoveryTitle')}</h1>
        <p>{t('onboarding.recoverySubtitle')}</p>
        <RecoveryCode code={created.recoveryCode} />
        <label className={o.check}>
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          <span>{t('onboarding.recoverySaved')}</span>
        </label>
        <Button variant="primary" size="lg" block disabled={!saved} onClick={() => onDone(created.user)}>
          {t('onboarding.finish')}
        </Button>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout step={1} total={2}>
      <h1>{t('invite.title', { household: invite.data.householdName })}</h1>
      <p>{t('invite.subtitle', { name: invite.data.name })}</p>
      <form className={s.form} onSubmit={submit} noValidate>
        <Field
          label={t('onboarding.username')}
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase())}
          hint={t('onboarding.usernameHint')}
          error={errors.username}
          autoComplete="username"
          autoCapitalize="none"
          autoFocus
        />
        <Field
          label={t('onboarding.password')}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={t('onboarding.passwordHint')}
          error={errors.password}
          autoComplete="new-password"
        />
        <Button variant="primary" size="lg" block loading={busy}>
          {t('invite.submit')}
        </Button>
      </form>
    </AuthLayout>
  )
}
