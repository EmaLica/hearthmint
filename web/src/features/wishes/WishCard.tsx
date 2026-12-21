import { Gift } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import type { Wish } from '../../lib/queries.ts'
import s from './Wishes.module.css'

export type WishSummary = Pick<Wish, 'id' | 'name' | 'priority' | 'dueDate' | 'status' | 'total' | 'partial' | 'image'>

export function Cover({ image }: { image: string | null }) {
  return image ? (
    <img className={s.cover} src={image} alt="" loading="lazy" />
  ) : (
    <span className={`${s.cover} ${s.noCover}`} aria-hidden>
      <Gift size={28} />
    </span>
  )
}

export function Price({ total, partial }: { total: number | null; partial: boolean }) {
  const t = useT()
  const f = useFormat()
  if (total === null) return <span className={s.sub}>{t('wish.noPrice')}</span>
  return (
    <span className={s.price}>
      <strong className="num">{f.money(total)}</strong>
      {partial ? <span className={s.pill}>{t('wish.partial')}</span> : null}
    </span>
  )
}

// quanto manca al traguardo: conta quello già speso e quello messo da parte
export function progressOf(w: Pick<Wish, 'total' | 'spent' | 'goal'>) {
  if (!w.total) return 0
  return Math.min(1, (w.spent + (w.goal?.saved ?? 0)) / w.total)
}

export function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.round(value * 100)
  return (
    <span className={s.track} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <span className={s.fill} style={{ width: `${pct}%` }} />
    </span>
  )
}

export function WishCard({ wish, to, children }: { wish: WishSummary; to: string; children?: ReactNode }) {
  const t = useT()
  const f = useFormat()
  return (
    <Link to={to} className={s.card}>
      <Cover image={wish.image} />
      <span className={s.cardBody}>
        <span className={s.cardName}>{wish.name}</span>
        <Price total={wish.total} partial={wish.partial} />
        <span className={s.sub}>
          {t(`wish.priority.${wish.priority}` as Key)}
          {wish.dueDate ? ` · ${t('wish.by', { date: f.day(wish.dueDate) })}` : ''}
        </span>
        {wish.status !== 'active' ? <span className={s.pill}>{t(`wish.status.${wish.status}` as Key)}</span> : null}
        {children}
      </span>
    </Link>
  )
}
