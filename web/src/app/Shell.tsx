import * as Menu from '@radix-ui/react-dropdown-menu'
import { Home, LineChart, LogOut, Moon, Sun, Languages, Wallet } from 'lucide-react'
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { NavLink } from 'react-router'
import { Mark } from '../features/auth/AuthLayout.tsx'
import { LocaleContext, useT } from '../lib/i18n/index.ts'
import type { Me } from '../lib/api.ts'
import { useSessionActions } from './session.ts'
import s from './Shell.module.css'

function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('hm.theme') ?? 'dark')
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('hm.theme', theme)
  }, [theme])
  return [theme, setTheme] as const
}

function Avatar({ name, color }: { name: string; color: string }) {
  return (
    <span className={s.avatar} style={{ background: color }} aria-hidden>
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}

export function Shell({ me, children }: { me: Me; children: ReactNode }) {
  const t = useT()
  const { locale, setLocale } = useContext(LocaleContext)
  const { logout } = useSessionActions()
  const [theme, setTheme] = useTheme()

  const tabs = [
    { to: '/home', label: t('nav.home'), icon: Home, soon: true },
    { to: '/', label: t('nav.personal'), icon: Wallet, soon: false },
    { to: '/invest', label: t('nav.invest'), icon: LineChart, soon: true },
  ]

  return (
    <div className={s.shell}>
      <header className={s.top}>
        <div className={s.topInner}>
          <div className={s.brand}>
            <Mark size={22} />
            <span>{me.household.name}</span>
          </div>
          <nav className={s.tabs} aria-label="Sezioni">
            {tabs.map((tab) =>
              tab.soon ? (
                <span key={tab.to} className={s.tab} aria-disabled title={t('common.soon')}>
                  {tab.label}
                  <em>{t('common.soon')}</em>
                </span>
              ) : (
                <NavLink key={tab.to} to={tab.to} end className={({ isActive }) => (isActive ? `${s.tab} ${s.active}` : s.tab)}>
                  {tab.label}
                </NavLink>
              ),
            )}
          </nav>
          <Menu.Root>
            <Menu.Trigger className={s.me} aria-label={me.user.name}>
              <Avatar name={me.user.name} color={me.user.color} />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content className={s.menu} align="end" sideOffset={8}>
                <div className={s.menuHead}>
                  <strong>{me.user.name}</strong>
                  <span>@{me.user.username}</span>
                </div>
                <Menu.Separator className={s.sep} />
                <Menu.Item className={s.item} onSelect={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
                  {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                  {theme === 'dark' ? 'Light' : 'Dark'}
                </Menu.Item>
                <Menu.Item className={s.item} onSelect={() => setLocale(locale === 'it' ? 'en' : 'it')}>
                  <Languages size={15} />
                  {locale === 'it' ? 'English' : 'Italiano'}
                </Menu.Item>
                <Menu.Separator className={s.sep} />
                <Menu.Item className={s.item} onSelect={logout}>
                  <LogOut size={15} />
                  {t('nav.logout')}
                </Menu.Item>
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
        </div>
      </header>

      <main className={s.main}>{children}</main>

      <nav className={s.bottom} aria-label="Sezioni">
        {tabs.map((tab) => {
          const Icon = tab.icon
          return tab.soon ? (
            <span key={tab.to} className={s.bottomTab} aria-disabled>
              <Icon size={20} strokeWidth={1.75} />
              <span>{tab.label}</span>
            </span>
          ) : (
            <NavLink key={tab.to} to={tab.to} end className={({ isActive }) => (isActive ? `${s.bottomTab} ${s.active}` : s.bottomTab)}>
              <Icon size={20} strokeWidth={1.75} />
              <span>{tab.label}</span>
            </NavLink>
          )
        })}
      </nav>
    </div>
  )
}
