import { useState } from 'react'
import { useT } from '../../lib/i18n/index.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import s from './Security.module.css'

export function CodeField({
  value,
  onChange,
  error,
  autoFocus,
  appOnly,
}: {
  value: string
  onChange: (v: string) => void
  error?: string | null
  autoFocus?: boolean
  appOnly?: boolean
}) {
  const t = useT()
  const [backup, setBackup] = useState(false)
  return (
    <div className={s.codeField}>
      <Field
        key={String(backup)}
        label={t(backup ? 'security.backupCode' : 'security.code')}
        hint={backup ? undefined : t('security.codeHint')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={backup ? 'text' : 'numeric'}
        autoComplete={backup ? 'off' : 'one-time-code'}
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={20}
        error={error ?? null}
        autoFocus={autoFocus}
      />
      {appOnly ? null : (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setBackup(!backup)
            onChange('')
          }}
        >
          {t(backup ? 'security.useApp' : 'security.useBackup')}
        </Button>
      )}
    </div>
  )
}
