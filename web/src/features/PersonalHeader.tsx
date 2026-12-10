import { ChevronLeft, ChevronRight } from 'lucide-react'
import { NavLink } from 'react-router'
import { todayLocal, lastMonths } from '@hearthmint/shared'
import { useFormat } from '../lib/format.ts'
import { useT } from '../lib/i18n/index.ts'
import s from './PersonalHeader.module.css'

export function shiftMonth(month: string, by: number) {
  if (by < 0) return lastMonths(1 - by, month)[0]!
  const [y, m] = month.split('-').map(Number) as [number, number]
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const f = useFormat()
  const current = todayLocal().slice(0, 7)
  return (
    <div className={s.month}>
      <button type="button" aria-label="Mese precedente" onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft size={16} />
      </button>
      <span>{f.month(month, 'long')}</span>
      <button
        type="button"
        aria-label="Mese successivo"
        disabled={month >= current}
        onClick={() => onChange(shiftMonth(month, 1))}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  )
}

export function PersonalHeader({ month, onMonth }: { month?: string; onMonth?: (m: string) => void }) {
  const t = useT()
  const links = [
    { to: '/', label: t('nav.overview') },
    { to: '/accounts', label: t('accounts.title') },
    { to: '/transactions', label: t('tx.title') },
    { to: '/payments', label: t('payment.title') },
    { to: '/budget', label: t('budget.title') },
    { to: '/goals', label: t('family.goals') },
    { to: '/wealth', label: t('dashboard.netWorth') },
  ]
  return (
    <div className={s.header}>
      <nav className={s.links}>
        {links.map((l) => (
          <NavLink key={l.to} to={l.to} end className={({ isActive }) => (isActive ? `${s.link} ${s.active}` : s.link)}>
            {l.label}
          </NavLink>
        ))}
      </nav>
      {month && onMonth ? <MonthPicker month={month} onChange={onMonth} /> : null}
    </div>
  )
}
