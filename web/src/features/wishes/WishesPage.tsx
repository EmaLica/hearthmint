import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { wishPriorities, wishStatuses } from '@hearthmint/shared'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useWishes } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { ErrorState } from '../../ui/ErrorState.tsx'
import { Select } from '../../ui/Select.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import { arrange, type Filters } from './list.ts'
import { NewWishSheet } from './sheets.tsx'
import { WishCard } from './WishCard.tsx'
import s from './Wishes.module.css'

export function WishesPage() {
  const t = useT()
  const wishes = useWishes()
  const [filters, setFilters] = useState<Filters>({ status: 'active', priority: 'all', sort: 'priority' })
  const [adding, setAdding] = useState(false)
  const shown = useMemo(() => arrange(wishes.data ?? [], filters), [wishes.data, filters])
  const change = (key: keyof Filters) => (e: { target: { value: string } }) =>
    setFilters((f) => ({ ...f, [key]: e.target.value }) as Filters)

  return (
    <>
      <PersonalHeader />
      {wishes.isError ? <ErrorState onRetry={() => void wishes.refetch()} /> : null}
      <div className={s.toolbar}>
        {wishes.data?.length ? (
          <div className={s.filters}>
            <Select label={t('wish.filterStatus')} value={filters.status} onChange={change('status')}>
              {(['all', ...wishStatuses] as const).map((v) => (
                <option key={v} value={v}>
                  {t(`wish.filter.${v}` as Key)}
                </option>
              ))}
            </Select>
            <Select label={t('wish.priority')} value={filters.priority} onChange={change('priority')}>
              <option value="all">{t('wish.anyPriority')}</option>
              {wishPriorities.map((v) => (
                <option key={v} value={v}>
                  {t(`wish.priority.${v}` as Key)}
                </option>
              ))}
            </Select>
            <Select label={t('wish.sort')} value={filters.sort} onChange={change('sort')}>
              {(['priority', 'price', 'date'] as const).map((v) => (
                <option key={v} value={v}>
                  {t(`wish.sort.${v}`)}
                </option>
              ))}
            </Select>
          </div>
        ) : (
          <span />
        )}
        <Button variant="primary" onClick={() => setAdding(true)}>
          <Plus size={16} />
          {t('wish.new')}
        </Button>
      </div>
      <div className={s.grid}>
        {shown.map((w) => (
          <WishCard key={w.id} wish={w} to={`/wishes/${w.id}`} />
        ))}
      </div>
      {wishes.isSuccess && !shown.length ? (
        <p className={s.empty}>{t(wishes.data.length ? 'wish.noneFiltered' : 'wish.none')}</p>
      ) : null}
      {adding ? <NewWishSheet onClose={() => setAdding(false)} /> : null}
    </>
  )
}
