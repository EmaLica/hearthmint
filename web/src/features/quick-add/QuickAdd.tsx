import { useEffect, useMemo, useState } from 'react'
import { parseAmount, todayLocal } from '@hearthmint/shared'
import { useT } from '../../lib/i18n/index.ts'
import { useAccounts, useCategories, useInvalidateMoney, useTransactions } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { CategoryIcon } from '../../ui/CategoryIcon.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { AmountPad, applyKey } from './AmountPad.tsx'
import { saveTransaction } from './sync.ts'
import s from './QuickAdd.module.css'

type Kind = 'expense' | 'income'

function yesterday() {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return todayLocal(d)
}

export function QuickAdd({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  onSaved?: (where: 'sent' | 'queued') => void
}) {
  const t = useT()
  const sep = t.locale === 'it' ? ',' : '.'
  const accounts = useAccounts()
  const categories = useCategories()
  const recent = useTransactions(todayLocal().slice(0, 7))
  const refresh = useInvalidateMoney()

  const [kind, setKind] = useState<Kind>('expense')
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [accountId, setAccountId] = useState<number | null>(null)
  const [date, setDate] = useState(todayLocal())
  const [note, setNote] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [forFamily, setForFamily] = useState(false)
  const [busy, setBusy] = useState(false)

  const active = (accounts.data ?? []).filter((a) => !a.archived)

  useEffect(() => {
    if (!open) return
    setAmount('')
    setNote('')
    setDate(todayLocal())
    setShowAll(false)
    setCategoryId(null)
    setForFamily(false)
  }, [open])

  useEffect(() => {
    if (accountId || !active.length) return
    const last = Number(localStorage.getItem('hm.lastAccount'))
    setAccountId(active.find((a) => a.id === last)?.id ?? active[0]!.id)
  }, [active, accountId])

  const cats = useMemo(() => {
    const usage = new Map<number, number>()
    for (const tx of recent.data ?? []) if (tx.categoryId) usage.set(tx.categoryId, (usage.get(tx.categoryId) ?? 0) + 1)
    return (categories.data ?? [])
      .filter((c) => c.kind === kind && !c.archived)
      .sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) || a.sort - b.sort)
  }, [categories.data, recent.data, kind])

  const selected = active.find((a) => a.id === accountId)
  const isPersonal = selected?.scope !== 'family'
  const visible = showAll ? cats : cats.slice(0, 6)
  const cents = amount ? parseAmount(amount, t.locale) : null
  const canSave = !!cents && !!accountId && !busy

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (/^[0-9]$/.test(e.key)) setAmount((a) => applyKey(a, e.key, sep))
      else if (e.key === ',' || e.key === '.') setAmount((a) => applyKey(a, sep, sep))
      else if (e.key === 'Backspace') setAmount((a) => applyKey(a, 'back', sep))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, sep])

  async function save() {
    if (!cents || !accountId) return
    setBusy(true)
    localStorage.setItem('hm.lastAccount', String(accountId))
    try {
      const where = await saveTransaction(
        {
          id: crypto.randomUUID(),
          kind,
          amount: cents,
          accountId,
          categoryId: categoryId ?? undefined,
          date,
          note: note.trim() || undefined,
          forFamily: kind === 'expense' && isPersonal && forFamily ? true : undefined,
        },
        refresh,
      )
      onSaved?.(where)
      onOpenChange(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('quick.title')}>
      <div className={s.body}>
        <div className={s.kinds} role="radiogroup" aria-label={t('quick.title')}>
          {(['expense', 'income'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              className={s.kindBtn}
              onClick={() => {
                setKind(k)
                setCategoryId(null)
              }}
            >
              {t(k === 'expense' ? 'tx.expense' : 'tx.income')}
            </button>
          ))}
        </div>

        <div className={`${s.amount} ${kind === 'income' ? s.amountIn : ''}`}>
          <span className={s.sign}>{kind === 'expense' ? '−' : '+'}</span>
          <span className="num" data-testid="amount">
            {amount || '0'}
          </span>
          <span className={s.currency}>€</span>
        </div>

        <div className={s.cats} role="radiogroup" aria-label={t('quick.category')}>
          {visible.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={categoryId === c.id}
              aria-label={c.name}
              className={s.cat}
              onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}
            >
              <CategoryIcon icon={c.icon} color={c.color} size={28} />
              <span>{c.name}</span>
            </button>
          ))}
          {!showAll && cats.length > 6 ? (
            <button type="button" className={`${s.cat} ${s.moreCat}`} onClick={() => setShowAll(true)}>
              <span>{t('quick.more')}</span>
            </button>
          ) : null}
        </div>

        <div className={s.meta}>
          <select
            aria-label={t('quick.account')}
            className={s.select}
            value={accountId ?? ''}
            onChange={(e) => setAccountId(Number(e.target.value))}
          >
            {active.map((a) => (
              <option key={a.id} value={a.id}>
                {a.scope === 'family' ? `${t('accounts.familyGroup')} · ${a.name}` : a.name}
              </option>
            ))}
          </select>
          <div className={s.dates}>
            <button type="button" aria-pressed={date === todayLocal()} onClick={() => setDate(todayLocal())}>
              {t('quick.today')}
            </button>
            <button type="button" aria-pressed={date === yesterday()} onClick={() => setDate(yesterday())}>
              {t('quick.yesterday')}
            </button>
            <input
              type="date"
              aria-label={t('quick.date')}
              value={date}
              max={todayLocal()}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
          </div>
        </div>

        {kind === 'expense' && isPersonal ? (
          <button
            type="button"
            role="switch"
            aria-checked={forFamily}
            aria-label={t('quick.forFamily')}
            className={s.family}
            onClick={() => setForFamily((v) => !v)}
          >
            <span className={s.switch} aria-hidden />
            <span>
              <strong>{t('quick.forFamily')}</strong>
              <em>{t('quick.forFamilyHint')}</em>
            </span>
          </button>
        ) : null}

        <input
          className={s.note}
          placeholder={`${t('quick.note')} · ${t('quick.notePlaceholder')}`}
          aria-label={t('quick.note')}
          value={note}
          maxLength={120}
          onChange={(e) => setNote(e.target.value)}
        />

        <AmountPad sep={sep} onKey={(k) => setAmount((a) => applyKey(a, k, sep))} />

        {!active.length && accounts.isSuccess ? <p className="muted">{t('quick.needsAccount')}</p> : null}

        <Button variant="primary" size="lg" block disabled={!canSave} loading={busy} onClick={save}>
          {t('common.save')}
        </Button>
      </div>
    </Sheet>
  )
}
