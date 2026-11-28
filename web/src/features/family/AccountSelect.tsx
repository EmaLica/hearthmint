import { useEffect } from 'react'
import { useT } from '../../lib/i18n/index.ts'
import { useAccounts } from '../../lib/queries.ts'
import s from './family.module.css'

export function AccountSelect({
  label,
  value,
  onChange,
  personalOnly,
}: {
  label: string
  value: number | null
  onChange: (id: number) => void
  personalOnly?: boolean
}) {
  const t = useT()
  const accounts = useAccounts()
  const list = (accounts.data ?? []).filter((a) => !a.archived && (!personalOnly || a.scope === 'personal'))
  const personal = list.filter((a) => a.scope === 'personal')
  const family = list.filter((a) => a.scope === 'family')

  useEffect(() => {
    if (value === null && list.length) onChange((family[0] ?? list[0])!.id)
  }, [value, list, family, onChange])

  return (
    <label className={s.selectField}>
      <span>{label}</span>
      <select className={s.select} value={value ?? ''} onChange={(e) => onChange(Number(e.target.value))}>
        {family.length ? (
          <optgroup label={t('accounts.familyGroup')}>
            {family.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </optgroup>
        ) : null}
        <optgroup label={t('nav.personal')}>
          {personal.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  )
}

export function AmountField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <label className={s.selectField}>
      <span>{label}</span>
      <input
        className={`${s.select} num`}
        inputMode="decimal"
        placeholder="0,00"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
