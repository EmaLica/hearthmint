import { useState, type FormEvent } from 'react'
import { api, ApiError, type User } from '../../lib/api.ts'
import { useT } from '../../lib/i18n/index.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { RecoveryCode } from '../onboarding/Onboarding.tsx'
import { CodeField } from '../security/CodeField.tsx'
import { AuthLayout } from './AuthLayout.tsx'
import s from './forms.module.css'

export function Recover({ onDone }: { onDone: (u: User) => void }) {
  const t = useT()
  const [username, setUsername] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [second, setSecond] = useState('')
  const [askSecond, setAskSecond] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ user: User; recoveryCode: string } | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 10) return setError(t('errors.password'))
    setBusy(true)
    setError(null)
    try {
      setResult(
        await api('/api/auth/recover', {
          json: { username, recoveryCode: code, newPassword: password, ...(askSecond ? { code: second } : {}) },
        }),
      )
    } catch (err) {
      const reason = err instanceof ApiError ? err.code : ''
      if (reason === 'code_required') return setAskSecond(true)
      setError(t(reason === 'too_many_attempts' ? 'login.tooMany' : reason === 'wrong_code' ? 'security.wrongCode' : 'recover.invalid'))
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

  return (
    <AuthLayout>
      <h1>{t('recover.title')}</h1>
      <form className={s.form} onSubmit={submit} noValidate>
        <Field
          label={t('onboarding.username')}
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase())}
          autoCapitalize="none"
          autoFocus
        />
        <Field
          label={t('recover.code')}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          autoCapitalize="characters"
          spellCheck={false}
        />
        <Field
          label={t('recover.newPassword')}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          error={askSecond ? null : error}
        />
        {askSecond ? <CodeField value={second} onChange={setSecond} error={error} autoFocus /> : null}
        <Button variant="primary" size="lg" block loading={busy}>
          {t('recover.submit')}
        </Button>
      </form>
    </AuthLayout>
  )
}
