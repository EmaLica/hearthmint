import { useContext, useState, type FormEvent } from 'react'
import { Check, Copy, Printer, UserPlus } from 'lucide-react'
import { api, ApiError, type User } from '../../lib/api.ts'
import { LocaleContext, useT, type Locale } from '../../lib/i18n/index.ts'
import { AuthLayout } from '../auth/AuthLayout.tsx'
import { Button } from '../../ui/Button.tsx'
import { Field, Segmented } from '../../ui/Field.tsx'
import s from './Onboarding.module.css'

const currencies = ['EUR', 'CHF', 'GBP', 'USD']
const usernameRe = /^[a-z0-9._-]{3,32}$/

type Invite = { name: string; url: string }

export function CopyButton({ text }: { text: string }) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      onClick={async () => {
        await navigator.clipboard?.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? t('common.copied') : t('common.copy')}
    </Button>
  )
}

export function RecoveryCode({ code }: { code: string }) {
  const t = useT()
  return (
    <div className={s.code}>
      <span className="num">{code}</span>
      <div className={s.codeActions}>
        <CopyButton text={code} />
        <Button type="button" size="sm" variant="ghost" onClick={() => window.print()}>
          <Printer size={14} />
          {t('common.print')}
        </Button>
      </div>
    </div>
  )
}

export function Onboarding({ onDone }: { onDone: (user: User) => void }) {
  const t = useT()
  const { locale, setLocale } = useContext(LocaleContext)
  const [step, setStep] = useState(1)

  const [householdName, setHouseholdName] = useState('')
  const [currency, setCurrency] = useState('EUR')

  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState(() => new URLSearchParams(location.search).get('setup') ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const [user, setUser] = useState<User | null>(null)
  const [recovery, setRecovery] = useState('')
  const [memberName, setMemberName] = useState('')
  const [invites, setInvites] = useState<Invite[]>([])
  const [saved, setSaved] = useState(false)

  function submitHousehold(e: FormEvent) {
    e.preventDefault()
    if (!householdName.trim()) return setErrors({ household: t('errors.required') })
    setErrors({})
    setStep(2)
  }

  async function submitAccount(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!name.trim()) errs.name = t('errors.required')
    if (!usernameRe.test(username)) errs.username = t('errors.username')
    if (password.length < 10) errs.password = t('errors.password')
    if (!token.trim()) errs.token = t('errors.required')
    setErrors(errs)
    if (Object.keys(errs).length) return

    setBusy(true)
    try {
      const res = await api<{ user: User; recoveryCode: string }>('/api/setup', {
        json: {
          token: token.trim(),
          household: { name: householdName.trim(), currency, locale },
          admin: { name: name.trim(), username, password },
        },
      })
      setUser(res.user)
      setRecovery(res.recoveryCode)
      setStep(3)
    } catch (err) {
      setErrors({ token: err instanceof ApiError && err.status === 403 ? t('errors.token') : t('common.error') })
    } finally {
      setBusy(false)
    }
  }

  async function addMember(e: FormEvent) {
    e.preventDefault()
    const n = memberName.trim()
    if (!n) return
    setBusy(true)
    try {
      const res = await api<{ url: string }>('/api/invites', { json: { name: n, role: 'member' } })
      setInvites((list) => [...list, { name: n, url: location.origin + res.url }])
      setMemberName('')
    } finally {
      setBusy(false)
    }
  }

  if (step === 1) {
    return (
      <AuthLayout step={1} total={4}>
        <h1>{t('onboarding.title')}</h1>
        <p>{t('onboarding.subtitle')}</p>
        <form className={s.form} onSubmit={submitHousehold} noValidate>
          <Segmented<Locale>
            label={t('onboarding.language')}
            value={locale}
            onChange={setLocale}
            options={[
              { value: 'it', label: 'Italiano' },
              { value: 'en', label: 'English' },
            ]}
          />
          <Field
            label={t('onboarding.householdName')}
            placeholder={t('onboarding.householdPlaceholder')}
            value={householdName}
            onChange={(e) => setHouseholdName(e.target.value)}
            error={errors.household}
            autoFocus
          />
          <Segmented
            label={t('onboarding.currency')}
            value={currency}
            onChange={setCurrency}
            options={currencies.map((c) => ({ value: c, label: c }))}
          />
          <Button variant="primary" size="lg" block>
            {t('common.continue')}
          </Button>
        </form>
      </AuthLayout>
    )
  }

  if (step === 2) {
    return (
      <AuthLayout step={2} total={4}>
        <h1>{t('onboarding.youTitle')}</h1>
        <p>{t('onboarding.youSubtitle')}</p>
        <form className={s.form} onSubmit={submitAccount} noValidate>
          <Field
            label={t('onboarding.name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={errors.name}
            autoComplete="given-name"
            autoFocus
          />
          <Field
            label={t('onboarding.username')}
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
            hint={t('onboarding.usernameHint')}
            error={errors.username}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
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
          <Field
            label={t('onboarding.token')}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            hint={t('onboarding.tokenHint')}
            error={errors.token}
            autoCapitalize="none"
            spellCheck={false}
            className={s.token}
          />
          <div className={s.actions}>
            <Button type="button" variant="ghost" size="lg" onClick={() => setStep(1)}>
              {t('common.back')}
            </Button>
            <Button variant="primary" size="lg" loading={busy} className={s.grow}>
              {t('common.continue')}
            </Button>
          </div>
        </form>
      </AuthLayout>
    )
  }

  if (step === 3) {
    return (
      <AuthLayout step={3} total={4}>
        <h1>{t('onboarding.membersTitle')}</h1>
        <p>{t('onboarding.membersSubtitle')}</p>
        <form className={s.inline} onSubmit={addMember}>
          <Field
            label={t('onboarding.memberName')}
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            className={s.grow}
            autoFocus
          />
          <Button variant="secondary" size="lg" loading={busy} disabled={!memberName.trim()}>
            <UserPlus size={16} />
            {t('onboarding.addMember')}
          </Button>
        </form>
        {invites.length ? (
          <ul className={s.invites}>
            {invites.map((i) => (
              <li key={i.url}>
                <div className={s.inviteHead}>
                  <span>{t('onboarding.inviteLink', { name: i.name })}</span>
                  <CopyButton text={i.url} />
                </div>
                <code className={s.url}>{i.url}</code>
              </li>
            ))}
            <li className={s.inviteNote}>{t('onboarding.inviteExpires')}</li>
          </ul>
        ) : null}
        <Button variant="primary" size="lg" block onClick={() => setStep(4)}>
          {invites.length ? t('common.continue') : t('onboarding.onlyMe')}
        </Button>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout step={4} total={4}>
      <h1>{t('onboarding.recoveryTitle')}</h1>
      <p>{t('onboarding.recoverySubtitle')}</p>
      <RecoveryCode code={recovery} />
      <label className={s.check}>
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        <span>{t('onboarding.recoverySaved')}</span>
      </label>
      <Button variant="primary" size="lg" block disabled={!saved} onClick={() => user && onDone(user)}>
        {t('onboarding.finish')}
      </Button>
    </AuthLayout>
  )
}
