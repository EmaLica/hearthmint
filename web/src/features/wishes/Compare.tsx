import { Check, ExternalLink, Pencil, RefreshCw, Trash2 } from 'lucide-react'
import { formatMoney, isWebLink } from '@hearthmint/shared'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import type { WishOption, WishPart } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Cover } from './WishCard.tsx'
import s from './Wishes.module.css'

function History({ history }: { history: NonNullable<WishOption['history']> }) {
  const t = useT()
  const f = useFormat()
  if (history.points.length < 2) return null
  return (
    <details className={s.history}>
      <summary>
        {t('wish.history')}
        <span className={`num ${history.change < 0 ? s.down : history.change > 0 ? s.up : ''}`}>{f.money(history.change, { sign: true })}</span>
      </summary>
      <dl className={s.lines}>
        <dt>{t('wish.min')}</dt>
        <dd className="num">{f.money(history.min)}</dd>
        <dt>{t('wish.max')}</dt>
        <dd className="num">{f.money(history.max)}</dd>
        <dt>{t('wish.change')}</dt>
        <dd className="num">{f.money(history.change, { sign: true })}</dd>
      </dl>
      <ol className={s.points}>
        {[...history.points].reverse().map((p) => (
          <li key={p.date}>
            <span>{f.day(p.date.slice(0, 10))}</span>
            <span className="num">{f.money(p.price)}</span>
          </li>
        ))}
      </ol>
    </details>
  )
}

export type OptionActions = {
  onChoose: (option: WishOption) => void
  onEdit: (option: WishOption) => void
  onRefresh: (option: WishOption) => void
  onDelete: (option: WishOption) => void
}

export function Compare({ part, label, actions }: { part: Pick<WishPart, 'chosenId' | 'options'> & { purchaseId?: string | null }; label: string; actions?: OptionActions }) {
  const t = useT()
  const f = useFormat()
  const lines = (o: WishOption) =>
    [
      [t('wish.shipping'), o.shipping],
      [t('wish.duties'), o.duties],
      [t('wish.otherCosts'), o.otherCosts],
    ].filter((l): l is [string, number] => !!l[1])

  const pictures = part.options.some((o) => o.image)
  if (!part.options.length) return <p className="muted">{t('wish.noOptions')}</p>
  return (
    <ul className={s.compare} aria-label={label} tabIndex={0}>
      {part.options.map((o) => {
        const chosen = o.id === part.chosenId
        return (
          <li key={o.id} className={`${s.option} ${chosen ? s.isChosen : ''}`}>
            {pictures ? <Cover image={o.image} /> : null}
            <h3>{o.title}</h3>
            {o.url && isWebLink(o.url) ? (
              <a className={s.shop} href={o.url} target="_blank" rel="noopener noreferrer">
                {o.shop ?? t('wish.open')}
                <ExternalLink size={13} aria-hidden />
              </a>
            ) : o.shop ? (
              <span className={s.sub}>{o.shop}</span>
            ) : null}
            <dl className={s.lines}>
              <dt>{t('wish.price')}</dt>
              <dd className="num">{o.price ? f.money(o.price) : '–'}</dd>
              {lines(o).map(([name, value]) => (
                <div key={name} className={s.line}>
                  <dt>{name}</dt>
                  <dd className="num">{f.money(value)}</dd>
                </div>
              ))}
              <dt className={s.sum}>{t('wish.total')}</dt>
              <dd className={`num ${s.sum}`}>{o.total ? f.money(o.total) : t('wish.noPrice')}</dd>
            </dl>
            {o.targetPrice ? <span className={s.sub}>{t('wish.targetAt', { amount: f.money(o.targetPrice) })}</span> : null}
            {o.originalAmount ? (
              <span className={s.sub}>
                {t('wish.original')}: {o.originalCurrency ? formatMoney(o.originalAmount, o.originalCurrency, t.locale) : f.money(o.originalAmount)}
              </span>
            ) : null}
            {o.pros ? (
              <p className={s.opinion}>
                <strong className={s.pro}>{t('wish.pros')}</strong>
                {o.pros}
              </p>
            ) : null}
            {o.cons ? (
              <p className={s.opinion}>
                <strong className={s.con}>{t('wish.cons')}</strong>
                {o.cons}
              </p>
            ) : null}
            {o.history ? <History history={o.history} /> : null}
            {actions ? (
              <div className={s.optionActions}>
                {part.purchaseId && !chosen ? (
                  <span />
                ) : chosen ? (
                  <span className={s.chosen}>
                    <Check size={14} aria-hidden />
                    {t('wish.chosen')}
                  </span>
                ) : (
                  <Button size="sm" onClick={() => actions.onChoose(o)}>
                    {t('wish.choose')}
                  </Button>
                )}
                <span className={s.icons}>
                  {o.url && isWebLink(o.url) && !part.purchaseId ? (
                    <Button size="sm" variant="ghost" aria-label={`${t('wish.refreshPrice')}: ${o.title}`} onClick={() => actions.onRefresh(o)}>
                      <RefreshCw size={14} />
                    </Button>
                  ) : null}
                  <Button size="sm" variant="ghost" aria-label={`${t('wish.editOption')}: ${o.title}`} onClick={() => actions.onEdit(o)}>
                    <Pencil size={14} />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`${t('common.delete')}: ${o.title}`} onClick={() => actions.onDelete(o)}>
                    <Trash2 size={14} />
                  </Button>
                </span>
              </div>
            ) : chosen ? (
              <span className={s.chosen}>
                <Check size={14} aria-hidden />
                {t('wish.chosen')}
              </span>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
