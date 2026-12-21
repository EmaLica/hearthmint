import { useState, type FormEvent } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'
import { parseAmount, todayLocal } from '@hearthmint/shared'
import { api, ApiError, type Me } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import {
  useAccounts,
  useFamilyWish,
  useFamilyWishes,
  useMembers,
  useRefreshWishes,
  useWishReservations,
  type SharedWish,
} from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { ErrorState } from '../../ui/ErrorState.tsx'
import { Field } from '../../ui/Field.tsx'
import { MoneyField } from '../../ui/MoneyField.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { AccountSelect } from '../family/AccountSelect.tsx'
import { FamilyHeader } from '../family/FamilyHeader.tsx'
import { BudgetEffect, CategorySelect } from './BuySheet.tsx'
import { Compare } from './Compare.tsx'
import { cents } from './draft.ts'
import { Price, WishCard } from './WishCard.tsx'
import s from './Wishes.module.css'

function Reserved({ wish, me }: { wish: SharedWish; me: Me }) {
  const t = useT()
  if (!wish.reservedBy) return null
  return (
    <span className={`${s.pill} ${s.taken}`}>
      {wish.reservedBy.id === me.user.id ? t('wish.reservedByMe') : t('wish.reservedBy', { name: wish.reservedBy.name })}
    </span>
  )
}

function Gifts() {
  const t = useT()
  const refresh = useRefreshWishes()
  const reservations = useWishReservations()
  if (!reservations.data?.length) return null
  return (
    <Card title={t('wish.gifts')} className={s.part}>
      <ul className={s.gifts}>
        {reservations.data.map((r) => (
          <li key={r.id}>
            <span>
              {r.wishId ? <Link to={`/home/wishes/${r.wishId}`}>{r.wishName}</Link> : r.wishName}{' '}
              <span className={s.sub}>
                {r.closedReason ? t(`wish.closed.${r.closedReason}`, { name: r.owner.name }) : t('wish.giftFor', { name: r.owner.name })}
              </span>
            </span>
            {r.closedReason ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void api(`/api/wishes/reservations/${r.id}`, { method: 'DELETE' })
                    .catch(() => {})
                    .then(refresh)
                }
              >
                {t('wish.dismiss')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function FamilyWishesPage({ me }: { me: Me }) {
  const t = useT()
  const groups = useFamilyWishes()
  return (
    <>
      <FamilyHeader />
      {groups.isError ? <ErrorState onRetry={() => void groups.refetch()} /> : null}
      <Gifts />
      {(groups.data ?? []).map(({ user, wishes }) => (
        <section key={user.id} className={s.group}>
          <h2>
            <i className={s.dot} style={{ background: user.color }} aria-hidden>
              {user.name.slice(0, 1).toUpperCase()}
            </i>
            {user.id === me.user.id ? t('wish.you') : user.name}
          </h2>
          <div className={s.grid}>
            {wishes.map((w) => (
              <WishCard key={w.id} wish={w} to={user.id === me.user.id ? `/wishes/${w.id}` : `/home/wishes/${w.id}`}>
                <Reserved wish={w} me={me} />
              </WishCard>
            ))}
          </div>
        </section>
      ))}
      {groups.isSuccess && !groups.data.length ? <p className={s.empty}>{t('wish.familyNone')}</p> : null}
    </>
  )
}

function GiftSheet({ wish, owner, onClose, onSaved }: { wish: SharedWish; owner: string; onClose: () => void; onSaved: () => void }) {
  const t = useT()
  const refresh = useRefreshWishes()
  const accounts = useAccounts()
  const [id] = useState(() => crypto.randomUUID())
  const [value, setValue] = useState(cents(wish.total))
  const [accountId, setAccountId] = useState<number | null>(null)
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [date, setDate] = useState(todayLocal)
  const [forFamily, setForFamily] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const amount = parseAmount(value, t.locale)
  const joint = !!accounts.data?.find((a) => a.id === accountId)?.owners.includes(wish.ownerId)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!amount) return setError(t('errors.amount'))
    if (!accountId || !date) return setError(t('errors.required'))
    setBusy(true)
    try {
      await api('/api/transactions', {
        json: { id, kind: 'expense', amount, accountId, date, note: wish.name, forFamily, ...(categoryId ? { categoryId } : {}) },
      })
      await refresh()
      onSaved()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t('wish.giftBuy')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <MoneyField label={t('wish.buyAmount')} value={value} onChange={(e) => setValue(e.target.value)} />
        <AccountSelect label={t('wish.buyAccount')} value={accountId} onChange={setAccountId} personalOnly />
        <div className={s.two}>
          <CategorySelect value={categoryId} onChange={setCategoryId} />
          <Field label={t('quick.date')} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <BudgetEffect categoryId={categoryId} amount={amount} date={date || todayLocal()} />
        <label className={s.check}>
          <input type="checkbox" checked={forFamily} onChange={(e) => setForFamily(e.target.checked)} />
          {t('quick.forFamily')}
        </label>
        {forFamily ? <p className={s.notice}>{t('wish.giftFamilyWarning', { name: owner })}</p> : null}
        {joint ? <p className={s.notice}>{t('wish.giftJointWarning', { name: owner })}</p> : null}
        {!forFamily && !joint ? <p className={s.sub}>{t('wish.giftPrivate')}</p> : null}
        {error ? <p className={s.error} role="alert">{error}</p> : null}
        <Button variant="primary" size="lg" block loading={busy}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}

function SharedDetail({ wish, me }: { wish: SharedWish; me: Me }) {
  const t = useT()
  const f = useFormat()
  const refresh = useRefreshWishes()
  const members = useMembers()
  const owner = members.data?.find((m) => m.id === wish.ownerId)?.name ?? ''
  const mine = wish.reservedBy?.id === me.user.id
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [paying, setPaying] = useState(false)

  async function reserve(method: 'POST' | 'DELETE') {
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/wishes/${wish.id}/reserve`, { method })
    } catch (err) {
      setMessage(t(err instanceof ApiError && err.code === 'taken' ? 'wish.taken' : 'common.error'))
    } finally {
      await refresh()
      setBusy(false)
    }
  }

  return (
    <>
      <Link to="/home/wishes" className={s.back}>
        <ChevronLeft size={16} aria-hidden />
        {t('wish.familyBack')}
      </Link>
      <Card className={s.head}>
        <div>
          <h1>{wish.name}</h1>
          <span className={s.sub}>
            {t('wish.giftFor', { name: owner })} · {t(`wish.priority.${wish.priority}` as Key)}
            {wish.dueDate ? ` · ${t('wish.by', { date: f.day(wish.dueDate) })}` : ''}
          </span>
        </div>
        <div className={s.headPrice}>
          <Price total={wish.total} partial={wish.partial} />
          <Reserved wish={wish} me={me} />
        </div>
        {wish.note ? <p className={s.note}>{wish.note}</p> : null}
        <div className={s.actions}>
          {mine ? (
            <>
              <Button size="sm" variant="primary" onClick={() => setPaying(true)}>
                {t('wish.giftBuy')}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => reserve('DELETE')}>
                {t('wish.unreserve')}
              </Button>
            </>
          ) : !wish.reservedBy ? (
            <Button size="sm" variant="primary" loading={busy} onClick={() => reserve('POST')}>
              {t('wish.reserve')}
            </Button>
          ) : null}
        </div>
        <span className={s.sub}>{t('wish.reserveInfo', { name: owner })}</span>
        {message ? <p role="status" className={s.sub}>{message}</p> : null}
      </Card>
      {wish.parts.map((p) => (
        <Card
          key={p.id}
          className={s.part}
          title={p.name || t('wish.options')}
          action={p.bought ? <span className={s.pill}>{t('wish.partBought')}</span> : null}
        >
          <Compare part={p} label={p.name || t('wish.options')} />
        </Card>
      ))}
      {paying ? <GiftSheet wish={wish} owner={owner} onClose={() => setPaying(false)} onSaved={() => setMessage(t('wish.giftSaved'))} /> : null}
    </>
  )
}

export function FamilyWishPage({ me }: { me: Me }) {
  const id = Number(useParams().id)
  const wish = useFamilyWish(id)
  if (wish.error instanceof ApiError && wish.error.status === 404) return <Navigate to="/home/wishes" replace />
  if (wish.data?.ownerId === me.user.id) return <Navigate to={`/wishes/${id}`} replace />
  return (
    <>
      <FamilyHeader />
      {wish.isError ? <ErrorState onRetry={() => void wish.refetch()} /> : null}
      {wish.data ? <SharedDetail wish={wish.data} me={me} /> : null}
    </>
  )
}
