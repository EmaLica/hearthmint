import { ChevronLeft, ChevronRight } from 'lucide-react'
import { todayLocal, lastMonths } from '@hearthmint/shared'
import { useFormat } from '../lib/format.ts'
import { useT } from '../lib/i18n/index.ts'
import { TabNav } from './TabNav.tsx'
import s from './PersonalHeader.module.css'

export function shiftMonth(month: string, by: number) {
  if (by < 0) return lastMonths(1 - by, month)[0]!
  const [y, m] = month.split('-').map(Number) as [number, number]
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const t = useT()
  const f = useFormat()
  const current = todayLocal().slice(0, 7)
  return (
    <div className={s.month}>
      <button type="button" aria-label={t('month.prev')} onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft size={16} />
      </button>
      <span>{f.month(month, 'long')}</span>
      <button
        type="button"
        aria-label={t('month.next')}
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
    { to: '/wishes', label: t('wish.title') },
    { to: '/wealth', label: t('dashboard.netWorth') },
  ]
  return (
    <div className={s.header}>
      <TabNav links={links} label={t('nav.sections')} />
      {month && onMonth ? <MonthPicker month={month} onChange={onMonth} /> : null}
    </div>
  )
}
