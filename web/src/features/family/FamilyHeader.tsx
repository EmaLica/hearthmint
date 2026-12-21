import { useT } from '../../lib/i18n/index.ts'
import { MonthPicker } from '../PersonalHeader.tsx'
import { TabNav } from '../TabNav.tsx'
import header from '../PersonalHeader.module.css'

export function FamilyHeader({ month, onMonth }: { month?: string; onMonth?: (m: string) => void }) {
  const t = useT()
  const links = [
    { to: '/home', label: t('family.overview') },
    { to: '/home/deadlines', label: t('family.deadlines') },
    { to: '/home/goals', label: t('family.goals') },
    { to: '/home/wishes', label: t('wish.title') },
    { to: '/home/requests', label: t('family.requests') },
  ]
  return (
    <div className={header.header}>
      <TabNav links={links} label={t('nav.sections')} />
      {month && onMonth ? <MonthPicker month={month} onChange={onMonth} /> : null}
    </div>
  )
}
