import type { ReactNode } from 'react'
import s from './AuthLayout.module.css'

export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <path
        d="M32 13 13 28v22a3 3 0 0 0 3 3h32a3 3 0 0 0 3-3V28Z"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      <path
        d="M32 46c-5-3-8-7-8-11 0-3 2-6 5-6 1.5 0 2.5.6 3 1.6.5-1 1.5-1.6 3-1.6 3 0 5 3 5 6 0 4-3 8-8 11Z"
        fill="var(--ember)"
      />
    </svg>
  )
}

export function AuthLayout({
  children,
  step,
  total,
}: {
  children: ReactNode
  step?: number
  total?: number
}) {
  return (
    <div className={s.page}>
      <div className={s.glow} aria-hidden />
      <main className={s.main}>
        <div className={s.brand}>
          <Mark />
          <span>Hearthmint</span>
        </div>
        {step && total ? (
          <div className={s.progress} aria-hidden>
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className={i < step ? s.done : undefined} />
            ))}
          </div>
        ) : null}
        <div className={s.panel}>{children}</div>
      </main>
    </div>
  )
}
