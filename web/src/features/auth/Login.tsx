import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, ApiError, type User } from '../../lib/api.ts'
import { useT } from '../../lib/i18n/index.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { CodeField } from '../security/CodeField.tsx'
import { AuthLayout } from './AuthLayout.tsx'
import s from './forms.module.css'

export function Login({ onDone }: { onDone: (u: User) => void }) {
  const t = useT()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [askCode, setAskCode] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { user } = await api<{ user: User }>('/api/auth/login', {
        json: { username, password, ...(askCode ? { code } : {}) },
      })
      onDone(user)
    } catch (err) {
      const reason = err instanceof ApiError ? err.code : ''
      if (reason === 'code_required') return setAskCode(true)
      if (reason === 'invalid_credentials') setAskCode(false)
      setError(t(reason === 'too_many_attempts' ? 'login.tooMany' : reason === 'wrong_code' ? 'security.wrongCode' : 'login.invalid'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <h1>{t('login.title')}</h1>
      <form className={s.form} onSubmit={submit}>
        <Field
          label={t('onboarding.username')}
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase())}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
        />
        <Field
          label={t('onboarding.password')}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          error={askCode ? null : error}
        />
        {askCode ? <CodeField value={code} onChange={setCode} error={error} autoFocus /> : null}
        <Button variant="primary" size="lg" block loading={busy}>
          {t('login.submit')}
        </Button>
        <Link to="/recover" className={s.link}>
          {t('login.forgot')}
        </Link>
      </form>
    </AuthLayout>
  )
}
