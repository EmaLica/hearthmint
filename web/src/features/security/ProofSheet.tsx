import { useState, type FormEvent, type ReactNode } from 'react'
import { ApiError } from '../../lib/api.ts'
import { useT } from '../../lib/i18n/index.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { CodeField } from './CodeField.tsx'
import s from './Security.module.css'

export type Proof = { password: string; code?: string }

// chiede la password, e il codice solo a chi ha la verifica attiva
export function ProofSheet({
  title,
  body,
  submitLabel,
  children,
  check,
  onSubmit,
  onClose,
}: {
  title: string
  body?: string
  submitLabel: string
  children?: ReactNode
  check?: () => string | null
  onSubmit: (proof: Proof) => Promise<void>
  onClose: () => void
}) {
  const t = useT()
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [askCode, setAskCode] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ on: 'password' | 'code' | 'form'; text: string } | null>(null)
  const errorOn = (field: string) => (error?.on === field ? error.text : null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const problem = check?.()
    if (problem) return setError({ on: 'form', text: problem })
    setBusy(true)
    setError(null)
    try {
      await onSubmit({ password, ...(askCode ? { code } : {}) })
      onClose()
    } catch (err) {
      const reason = err instanceof ApiError ? err.code : ''
      if (reason === 'code_required') setAskCode(true)
      else if (reason === 'wrong_password') setError({ on: 'password', text: t('security.wrongPassword') })
      else if (reason === 'wrong_code') setError({ on: 'code', text: t('security.wrongCode') })
      else setError({ on: 'form', text: t(reason === 'too_many_attempts' ? 'security.tooMany' : 'common.error') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={title}>
      <form className={s.form} onSubmit={submit} noValidate>
        {body ? <p className={s.sub}>{body}</p> : null}
        <Field
          label={t('security.yourPassword')}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errorOn('password')}
          autoFocus
        />
        {children}
        {askCode ? <CodeField value={code} onChange={setCode} error={errorOn('code')} autoFocus /> : null}
        {errorOn('form') ? <p className={s.error} role="alert">{errorOn('form')}</p> : null}
        <Button variant="primary" size="lg" block loading={busy} disabled={!password}>
          {submitLabel}
        </Button>
      </form>
    </Sheet>
  )
}
