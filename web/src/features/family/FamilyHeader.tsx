import { NavLink } from 'react-router'
import { useT } from '../../lib/i18n/index.ts'
import { MonthPicker } from '../PersonalHeader.tsx'
import s from '../PersonalHeader.module.css'

export function FamilyHeader({ month, onMonth }: { month?: string; onMonth?: (m: string) => void }) {
  const t = useT()
  const links = [
    { to: '/home', label: t('family.overview') },
    { to: '/home/deadlines', label: t('family.deadlines') },
    { to: '/home/goals', label: t('family.goals') },
    { to: '/home/requests', label: t('family.requests') },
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
