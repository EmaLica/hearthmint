import type { HTMLAttributes, ReactNode } from 'react'
import s from './Card.module.css'

export function Card({
  title,
  action,
  children,
  className,
  ...rest
}: HTMLAttributes<HTMLElement> & { title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={[s.card, className].filter(Boolean).join(' ')} {...rest}>
      {title || action ? (
        <header className={s.header}>
          {title ? <h2 className={s.title}>{title}</h2> : <span />}
          {action}
        </header>
      ) : null}
      {children}
    </section>
  )
}
