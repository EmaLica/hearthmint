import { forwardRef, type ComponentProps } from 'react'
import { Field } from './Field.tsx'

export const MoneyField = forwardRef<HTMLInputElement, ComponentProps<typeof Field>>(function MoneyField(props, ref) {
  return <Field ref={ref} inputMode="decimal" placeholder="0,00" autoComplete="off" {...props} />
})
