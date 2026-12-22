import * as Menu from '@radix-ui/react-dropdown-menu'
import { Bell, BellOff, CloudOff, Home, Users, LineChart, LogOut, Moon, Plus, ShieldCheck, Sun, Languages, Wallet } from 'lucide-react'
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router'
import { Mark } from '../features/auth/AuthLayout.tsx'
import { LocaleContext, useT } from '../lib/i18n/index.ts'
import type { Me } from '../lib/api.ts'
import { useSessionActions } from './session.ts'
import { ConfirmSheet } from '../ui/ConfirmSheet.tsx'
import { QuickAdd } from '../features/quick-add/QuickAdd.tsx'
import { useBackgroundSync } from '../features/quick-add/sync.ts'
import { currentSubscription, disablePush, enablePush, pushSupported, resumePush } from '../lib/push.ts'
import { SecurityNotice } from '../features/security/Notice.tsx'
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
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const section = pathname.startsWith('/home') ? '/home' : pathname.startsWith('/invest') ? '/invest' : pathname.startsWith('/settings') ? '' : '/'
  const [adding, setAdding] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const { waiting, stuck, discard } = useBackgroundSync()
  const [pushOn, setPushOn] = useState(false)
  const [discarding, setDiscarding] = useState(false)

  useEffect(() => {
    currentSubscription().then((s) => setPushOn(!!s)).catch(() => {})
    resumePush().catch(() => {})
  }, [])

  async function togglePush() {
    if (!pushSupported()) return setToast(t('push.unsupported'))
    try {
      if (pushOn) {
        await disablePush()
        setPushOn(false)
      } else {
        setPushOn(await enablePush())
      }
    } catch {
      setToast(t('common.error'))
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) {
        e.preventDefault()
        setAdding(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(id)
  }, [toast])

  const tabs = [
    { to: '/home', label: t('nav.home'), icon: Home, soon: false },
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
          <nav className={s.tabs} aria-label={t('nav.sections')}>
            {tabs.map((tab) =>
              tab.soon ? (
                <span key={tab.to} className={s.tab} aria-disabled title={t('common.soon')}>
                  {tab.label}
                  <em>{t('common.soon')}</em>
                </span>
              ) : (
                <NavLink key={tab.to} to={tab.to} className={section === tab.to ? `${s.tab} ${s.active}` : s.tab}>
                  {tab.label}
                </NavLink>
              ),
            )}
          </nav>
          <div className={s.right}>
          {waiting ? (
            <span className={s.pending} title={t('quick.pending', { n: waiting })}>
              <CloudOff size={14} />
              <span className="num">{waiting}</span>
            </span>
          ) : null}
          {stuck ? (
            <button
              type="button"
              className={s.pending}
              title={t('quick.stuck', { n: stuck })}
              onClick={() => setDiscarding(true)}
            >
              <span>{t('quick.stuck', { n: stuck })}</span>
            </button>
          ) : null}
          <button type="button" className={s.add} onClick={() => setAdding(true)}>
            <Plus size={15} />
            <span>{t('quick.title')}</span>
            <kbd>N</kbd>
          </button>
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
                {me.user.role === 'admin' ? (
                  <Menu.Item className={s.item} onSelect={() => navigate('/settings/family')}>
                    <Users size={15} />
                    {t('admin.title')}
                  </Menu.Item>
                ) : null}
                <Menu.Item className={s.item} onSelect={() => navigate('/settings/security')}>
                  <ShieldCheck size={15} />
                  {t('security.title')}
                </Menu.Item>
                <Menu.Item className={s.item} onSelect={togglePush}>
                  {pushOn ? <BellOff size={15} /> : <Bell size={15} />}
                  {pushOn ? t('push.off') : t('push.on')}
                </Menu.Item>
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
        </div>
      </header>

      <main className={s.main}>
        <SecurityNotice />
        {children}
      </main>

      <button type="button" className={s.fab} aria-label={t('quick.title')} onClick={() => setAdding(true)}>
        <Plus size={24} strokeWidth={2.2} />
      </button>

      <QuickAdd
        open={adding}
        onOpenChange={setAdding}
        onSaved={(where) => setToast(t(where === 'sent' ? 'quick.saved' : 'quick.savedOffline'))}
      />

      <ConfirmSheet
        open={discarding}
        title={t('quick.stuck', { n: stuck })}
        body={t('quick.stuckConfirm', { n: stuck })}
        confirmLabel={t('common.delete')}
        onConfirm={() => {
          discard()
          setDiscarding(false)
        }}
        onClose={() => setDiscarding(false)}
      />

      {toast ? (
        <div className={s.toast} role="status">
          {toast}
        </div>
      ) : null}

      <nav className={s.bottom} aria-label={t('nav.sections')}>
        {tabs.filter((tab) => !tab.soon).map((tab) => {
          const Icon = tab.icon
          return (
            <NavLink key={tab.to} to={tab.to} className={section === tab.to ? `${s.bottomTab} ${s.active}` : s.bottomTab}>
              <Icon size={20} strokeWidth={1.75} />
              <span>{tab.label}</span>
            </NavLink>
          )
        })}
      </nav>
    </div>
  )
}
