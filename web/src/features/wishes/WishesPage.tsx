import { useMemo, useState } from 'react'
import { CalendarRange, Plus } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { wishPriorities, wishStatuses } from '@hearthmint/shared'
import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useWishes, useWishSettings, type Wish } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { ErrorState } from '../../ui/ErrorState.tsx'
import { Select } from '../../ui/Select.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import { arrange, notSpent, sharedLink, type Filters } from './list.ts'
import { PauseSheet, ThresholdSheet } from './Pause.tsx'
import { NewWishSheet } from './sheets.tsx'
import { Progress, progressOf, WishCard } from './WishCard.tsx'
import s from './Wishes.module.css'

export function WishesPage() {
  const t = useT()
  const f = useFormat()
  const wishes = useWishes()
  const settings = useWishSettings()
  const [params, setParams] = useSearchParams()
  const shared = useMemo(() => sharedLink(params), [params])
  const [filters, setFilters] = useState<Filters>({ status: 'active', priority: 'all', sort: 'priority' })
  const [adding, setAdding] = useState(false)
  const [pausing, setPausing] = useState<Wish | null>(null)
  const [threshold, setThreshold] = useState(false)
  const shown = useMemo(() => arrange(wishes.data ?? [], filters), [wishes.data, filters])
  const pauseOver = settings.data?.pauseOver
  const dropped = notSpent(wishes.data ?? [])

  function closeNew() {
    setAdding(false)
    if (shared) setParams({}, { replace: true })
  }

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
        <div className={s.toolbarActions}>
          {wishes.data?.length ? (
            <Link to="/wishes/plan" className={s.planLink}>
              <CalendarRange size={16} aria-hidden />
              {t('wish.plan')}
            </Link>
          ) : null}
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus size={16} />
            {t('wish.new')}
          </Button>
        </div>
      </div>
      {filters.status === 'dropped' && dropped ? (
        <p className={s.notSpent}>
          {t('wish.notSpent')} <strong className="num">{f.money(dropped)}</strong>
        </p>
      ) : null}
      <div className={s.grid}>
        {shown.map((w) => (
          <WishCard key={w.id} wish={w} to={`/wishes/${w.id}`}>
            {w.goal || w.spent ? <Progress value={progressOf(w)} label={t('wish.money')} /> : null}
          </WishCard>
        ))}
      </div>
      {wishes.isSuccess && !shown.length ? (
        <p className={s.empty}>{t(wishes.data.length ? 'wish.noneFiltered' : 'wish.none')}</p>
      ) : null}
      {settings.data ? (
        <p className={`${s.sub} ${s.pauseLine}`}>
          {pauseOver ? t('wish.pauseOn', { amount: f.money(pauseOver) }) : t('wish.pauseOff')}{' '}
          <Button size="sm" variant="ghost" onClick={() => setThreshold(true)}>
            {t('wish.pauseChange')}
          </Button>
        </p>
      ) : null}
      {adding || shared ? (
        <NewWishSheet
          {...shared}
          onClose={closeNew}
          onSaved={(w) => pauseOver && w.total && w.total > pauseOver && setPausing(w)}
        />
      ) : null}
      {pausing ? <PauseSheet wish={pausing} proposed onClose={() => setPausing(null)} /> : null}
      {threshold ? <ThresholdSheet value={pauseOver ?? null} onClose={() => setThreshold(false)} /> : null}
    </>
  )
}
