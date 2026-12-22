import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLocation } from 'react-router'
import { todayLocal, lastMonths } from '@hearthmint/shared'
import { isCurrent, personalSections } from '../app/sections.ts'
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
  const { pathname } = useLocation()
  const links = personalSections.map(({ to, label }) => ({ to, label: t(label) }))
  const here = links.find((l) => isCurrent(l.to, pathname))
  return (
    <div className={s.header}>
      <div className={s.wide}>
        <TabNav links={links} label={t('nav.sections')} />
      </div>
      <h1 className={s.here}>{here?.label}</h1>
      {month && onMonth ? <MonthPicker month={month} onChange={onMonth} /> : null}
    </div>
  )
}
