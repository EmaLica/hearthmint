import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react'
import s from './Field.module.css'

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  hint?: ReactNode
  error?: string | null
}

export const Field = forwardRef<HTMLInputElement, Props>(function Field(
  { label, hint, error, className, id, ...rest },
  ref,
) {
  const auto = useId()
  const inputId = id ?? auto
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined
  return (
    <div className={[s.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId} className={s.label}>
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        className={s.input}
        aria-invalid={!!error || undefined}
        aria-describedby={describedBy}
        {...rest}
      />
      {error ? (
        <p id={`${inputId}-error`} className={s.error} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className={s.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  )
})

export function Segmented<T extends string>({
  label,
  hideLabel,
  value,
  options,
  onChange,
}: {
  label: string
  hideLabel?: boolean
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className={s.field}>
      <span className={hideLabel ? 'visually-hidden' : s.label}>{label}</span>
      <div className={s.segmented} role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            className={s.segment}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
