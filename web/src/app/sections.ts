import { ArrowLeftRight, CalendarClock, ChartPie, Gift, Landmark, LayoutDashboard, PiggyBank, Wallet } from 'lucide-react'

// quelle con bar stanno nella barra in basso del telefono, le altre sotto "Altro"
export const personalSections = [
  { to: '/', label: 'nav.overview', icon: LayoutDashboard, bar: true },
  { to: '/accounts', label: 'accounts.title', icon: Wallet, bar: false },
  { to: '/transactions', label: 'tx.title', icon: ArrowLeftRight, bar: true },
  { to: '/payments', label: 'payment.title', icon: CalendarClock, bar: true },
  { to: '/budget', label: 'budget.title', icon: ChartPie, bar: false },
  { to: '/goals', label: 'family.goals', icon: PiggyBank, bar: false },
  { to: '/wishes', label: 'wish.title', icon: Gift, bar: false },
  { to: '/wealth', label: 'dashboard.netWorth', icon: Landmark, bar: false },
] as const

export const isCurrent = (to: string, pathname: string) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`))
