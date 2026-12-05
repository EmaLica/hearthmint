import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes } from 'react'
import s from './Field.module.css'

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string
  hint?: ReactNode
}

export const Select = forwardRef<HTMLSelectElement, Props>(function Select(
  { label, hint, className, id, children, ...rest },
  ref,
) {
  const auto = useId()
  const selectId = id ?? auto
  return (
    <div className={[s.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={selectId} className={s.label}>
        {label}
      </label>
      <select ref={ref} id={selectId} className={s.select} aria-describedby={hint ? `${selectId}-hint` : undefined} {...rest}>
        {children}
      </select>
      {hint ? (
        <p id={`${selectId}-hint`} className={s.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  )
})
