import { useEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router'
import s from './PersonalHeader.module.css'

// riga di schede che scorre in orizzontale: quella attiva resta sempre in vista
export function TabNav({ links, label }: { links: { to: string; label: string }[]; label: string }) {
  const ref = useRef<HTMLElement>(null)
  const { pathname } = useLocation()

  useEffect(() => {
    const active = ref.current?.querySelector('[aria-current="page"]')
    active?.scrollIntoView?.({ inline: 'center', block: 'nearest' })
  }, [pathname])

  return (
    <nav ref={ref} className={s.links} aria-label={label}>
      {links.map((l) => (
        <NavLink key={l.to} to={l.to} end={l.to === '/' || l.to === '/home'} className={({ isActive }) => (isActive ? `${s.link} ${s.active}` : s.link)}>
          {l.label}
        </NavLink>
      ))}
    </nav>
  )
}
