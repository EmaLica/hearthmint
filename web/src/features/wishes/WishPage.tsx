import { useState } from 'react'
import { ChevronLeft, Pencil, Plus, Trash2 } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import type { WishStatus } from '@hearthmint/shared'
import { api, ApiError } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useAccounts, useRefreshWishes, useWish, type Wish, type WishOption, type WishPart } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { ConfirmSheet } from '../../ui/ConfirmSheet.tsx'
import { ErrorState } from '../../ui/ErrorState.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import { Compare } from './Compare.tsx'
import { AffordCard, MoneyCard } from './Money.tsx'
import { BuySheet } from './BuySheet.tsx'
import { EditWishSheet, OptionSheet, PartSheet } from './sheets.tsx'
import { Price } from './WishCard.tsx'
import s from './Wishes.module.css'

type Dialog =
  | { kind: 'edit' }
  | { kind: 'buy' }
  | { kind: 'undo'; id: string; amount: number }
  | { kind: 'part'; part?: WishPart }
  | { kind: 'option'; part: WishPart; option?: WishOption }
  | { kind: 'delete'; path: string; name: string; body: Key }

function Detail({ wish }: { wish: Wish }) {
  const t = useT()
  const f = useFormat()
  const refresh = useRefreshWishes()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const base = `/api/wishes/${wish.id}`
  const close = () => setDialog(null)
  const split = wish.parts.length > 1 || !!wish.parts[0]?.name
  const allBought = wish.parts.every((p) => p.purchaseId)
  const open = wish.status === 'active' || wish.status === 'paused'

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await refresh()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  const setStatus = (status: WishStatus) => run(() => api(base, { method: 'PATCH', json: { status } }))

  async function remove(path: string) {
    await run(() => api(path, { method: 'DELETE' }))
    close()
    if (path === base) navigate('/wishes', { replace: true })
  }

  return (
    <>
      <Link to="/wishes" className={s.back}>
        <ChevronLeft size={16} aria-hidden />
        {t('wish.back')}
      </Link>
      <Card className={s.head}>
        <div className={s.headTop}>
          <div>
            <h1>{wish.name}</h1>
            <span className={s.sub}>
              {t(`wish.priority.${wish.priority}` as Key)}
              {wish.dueDate ? ` · ${t('wish.by', { date: f.day(wish.dueDate) })}` : ''}
              {wish.visibility === 'family' ? ` · ${t('wish.shared')}` : ''}
            </span>
          </div>
          <span className={s.icons}>
            <Button size="sm" variant="ghost" aria-label={t('wish.edit')} onClick={() => setDialog({ kind: 'edit' })}>
              <Pencil size={14} />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={t('common.delete')}
              onClick={() => setDialog({ kind: 'delete', path: base, name: wish.name, body: 'wish.deleteBody' })}
            >
              <Trash2 size={14} />
            </Button>
          </span>
        </div>
        <div className={s.headPrice}>
          <Price total={wish.total} partial={wish.partial} />
          {wish.status !== 'active' ? <span className={s.pill}>{t(`wish.status.${wish.status}` as Key)}</span> : null}
        </div>
        {wish.note ? <p className={s.note}>{wish.note}</p> : null}
        <div className={s.actions}>
          {open ? (
            <Button size="sm" variant="primary" onClick={() => setDialog({ kind: 'buy' })}>
              {t('wish.buy')}
            </Button>
          ) : null}
          {wish.status === 'active' ? (
            <Button size="sm" disabled={busy} onClick={() => setStatus('paused')}>
              {t('wish.pause')}
            </Button>
          ) : allBought ? null : (
            <Button size="sm" disabled={busy} onClick={() => setStatus('active')}>
              {t('wish.resume')}
            </Button>
          )}
          {open ? (
            <>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setStatus('bought')}>
                {t('wish.haveIt')}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setStatus('dropped')}>
                {t('wish.drop')}
              </Button>
            </>
          ) : null}
        </div>
        {error ? <p className={s.error} role="alert">{error}</p> : null}
        {wish.purchases.length ? (
          <ul className={s.purchases} aria-label={t('wish.purchases')}>
            {wish.purchases.map((p) => (
              <li key={p.id}>
                <span>
                  {f.day(p.date)} · <span className="num">{f.money(p.amount)}</span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'undo', id: p.id, amount: p.amount })}>
                  {t('wish.undo')}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      {open || wish.goal ? (
        <div className={s.moneyGrid}>
          <MoneyCard wish={wish} open={open} />
          {open ? <AffordCard wish={wish} /> : null}
        </div>
      ) : null}

      {wish.parts.map((part) => (
        <Card
          key={part.id}
          className={s.part}
          title={split ? part.name || t('wish.options') : t('wish.options')}
          action={
            <span className={s.icons}>
              {split ? (
                <>
                  <Button size="sm" variant="ghost" aria-label={`${t('wish.renamePart')}: ${part.name}`} onClick={() => setDialog({ kind: 'part', part })}>
                    <Pencil size={14} />
                  </Button>
                  {part.purchaseId ? (
                    <span className={s.pill}>{t('wish.partBought')}</span>
                  ) : wish.parts.length > 1 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`${t('wish.deletePart')}: ${part.name}`}
                      onClick={() => setDialog({ kind: 'delete', path: `${base}/parts/${part.id}`, name: part.name, body: 'wish.deletePartBody' })}
                    >
                      <Trash2 size={14} />
                    </Button>
                  ) : null}
                </>
              ) : null}
              <Button size="sm" onClick={() => setDialog({ kind: 'option', part })}>
                <Plus size={14} />
                {t('wish.addOption')}
              </Button>
            </span>
          }
        >
          <Compare
            part={part}
            label={part.name || t('wish.options')}
            actions={{
              onChoose: (o) => void run(() => api(`${base}/parts/${part.id}`, { method: 'PATCH', json: { chosenId: o.id } })),
              onEdit: (option) => setDialog({ kind: 'option', part, option }),
              onDelete: (o) => setDialog({ kind: 'delete', path: `${base}/options/${o.id}`, name: o.title, body: 'wish.deleteOptionBody' }),
            }}
          />
        </Card>
      ))}

      <Button variant="ghost" onClick={() => setDialog({ kind: 'part' })}>
        <Plus size={16} />
        {t(split ? 'wish.addAnotherPart' : 'wish.addPart')}
      </Button>

      {dialog?.kind === 'edit' ? <EditWishSheet wish={wish} onClose={close} /> : null}
      {dialog?.kind === 'part' ? <PartSheet wish={wish} part={dialog.part} onClose={close} /> : null}
      {dialog?.kind === 'option' ? <OptionSheet wish={wish} part={dialog.part} option={dialog.option} onClose={close} /> : null}
      {dialog?.kind === 'buy' ? <BuySheet wish={wish} onClose={close} /> : null}
      <ConfirmSheet
        open={dialog?.kind === 'undo'}
        title={t('wish.undoTitle')}
        body={dialog?.kind === 'undo' ? t('wish.undoBody', { amount: f.money(dialog.amount) }) : undefined}
        confirmLabel={t('wish.undo')}
        busy={busy}
        onConfirm={() =>
          dialog?.kind === 'undo' && void run(() => api(`${base}/purchases/${dialog.id}/undo`, { method: 'POST' })).then(close)
        }
        onClose={close}
      />
      <ConfirmSheet
        open={dialog?.kind === 'delete'}
        title={dialog?.kind === 'delete' ? t('wish.deleteTitle', { name: dialog.name }) : ''}
        body={dialog?.kind === 'delete' ? t(dialog.body) : undefined}
        confirmLabel={t('common.delete')}
        busy={busy}
        onConfirm={() => dialog?.kind === 'delete' && void remove(dialog.path)}
        onClose={close}
      />
    </>
  )
}

export function WishPage() {
  const wish = useWish(Number(useParams().id))
  useAccounts()
  if (wish.error instanceof ApiError && wish.error.status === 404) return <Navigate to="/wishes" replace />
  return (
    <>
      <PersonalHeader />
      {wish.isError ? <ErrorState onRetry={() => void wish.refetch()} /> : null}
      {wish.data ? <Detail key={wish.data.id} wish={wish.data} /> : null}
    </>
  )
}
