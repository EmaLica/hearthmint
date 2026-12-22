import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { api, ApiError, type User } from '../../lib/api.ts'
import { useT } from '../../lib/i18n/index.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { RecoveryCode } from '../onboarding/Onboarding.tsx'
import { AuthLayout } from './AuthLayout.tsx'
import s from './forms.module.css'

export function Reset({ onDone }: { onDone: (u: User) => void }) {
  const t = useT()
  const { token = '' } = useParams()
  const path = `/api/auth/reset/${token}`
  const reset = useQuery({ queryKey: ['reset', token], queryFn: () => api<{ name: string; username: string }>(path), retry: false })
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ user: User; recoveryCode: string } | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 10) return setError(t('errors.password'))
    setBusy(true)
    setError(null)
    try {
      setResult(await api(path, { json: { newPassword: password } }))
    } catch (err) {
      setError(t(err instanceof ApiError && err.status === 404 ? 'reset.invalid' : 'common.error'))
    } finally {
      setBusy(false)
    }
  }

  if (result) {
    return (
      <AuthLayout>
        <h1>{t('onboarding.recoveryTitle')}</h1>
        <p>{t('recover.newCode')}</p>
        <RecoveryCode code={result.recoveryCode} />
        <Button variant="primary" size="lg" block onClick={() => onDone(result.user)}>
          {t('onboarding.finish')}
        </Button>
      </AuthLayout>
    )
  }
  if (reset.isLoading) return <AuthLayout>{t('common.loading')}</AuthLayout>
  if (!reset.data) {
    return (
      <AuthLayout>
        <p className={s.notice}>{t('reset.invalid')}</p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <h1>{t('reset.title', { name: reset.data.name })}</h1>
      <p>{t('reset.body', { username: reset.data.username })}</p>
      <form className={s.form} onSubmit={submit} noValidate>
        <Field
          label={t('recover.newPassword')}
          hint={t('onboarding.passwordHint')}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          error={error}
          autoFocus
        />
        <Button variant="primary" size="lg" block loading={busy}>
          {t('recover.submit')}
        </Button>
      </form>
    </AuthLayout>
  )
}
