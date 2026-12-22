import { useState } from 'react'
import { Home, Menu } from 'lucide-react'
import { NavLink, useLocation } from 'react-router'
import { useT } from '../lib/i18n/index.ts'
import { Sheet } from '../ui/Sheet.tsx'
import { isCurrent, personalSections } from './sections.ts'
import s from './Shell.module.css'

export function MobileNav() {
  const t = useT()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const bar = [...personalSections.filter((x) => x.bar), { to: '/home', label: 'nav.home', icon: Home } as const]
  const more = personalSections.filter((x) => !x.bar)
  const inMore = more.some((x) => isCurrent(x.to, pathname))

  return (
    <>
      <nav className={s.bottom} aria-label={t('nav.sections')}>
        {bar.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? `${s.bottomTab} ${s.active}` : s.bottomTab)}>
            <Icon size={20} strokeWidth={1.75} />
            <span>{t(label)}</span>
          </NavLink>
        ))}
        <button type="button" className={inMore ? `${s.bottomTab} ${s.active}` : s.bottomTab} aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <Menu size={20} strokeWidth={1.75} />
          <span>{t('nav.more')}</span>
        </button>
      </nav>
      <Sheet open={open} onOpenChange={setOpen} title={t('nav.more')}>
        <ul className={s.more}>
          {more.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink to={to} onClick={() => setOpen(false)}>
                <Icon size={20} strokeWidth={1.75} />
                {t(label)}
              </NavLink>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  )
}
