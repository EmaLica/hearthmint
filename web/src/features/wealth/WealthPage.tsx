import { useState, type FormEvent } from 'react'
import { Building2, Car, Gem, HandCoins, Landmark, Package, Plus, Receipt, TrendingUp } from 'lucide-react'
import { assetKinds, isDebtKind, parseAmount, todayLocal, type AssetKind } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useInvalidateMoney, useSummary, useWealth, type Asset } from '../../lib/queries.ts'
import { AreaChart } from '../../charts/AreaChart.tsx'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { ConfirmSheet } from '../../ui/ConfirmSheet.tsx'
import { Field } from '../../ui/Field.tsx'
import { MoneyField } from '../../ui/MoneyField.tsx'
import { Select } from '../../ui/Select.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import { AlreadyThere } from '../payments/AlreadyThere.tsx'
import { SharingCard } from './SharingCard.tsx'
import s from './Wealth.module.css'

const icons = {
  property: Building2,
  investment: TrendingUp,
  vehicle: Car,
  valuables: Gem,
  other: Package,
  mortgage: Landmark,
  loan: HandCoins,
  debt: Receipt,
} as const

const cents = (n: number) => (n / 100).toFixed(2).replace('.', ',')

export function AssetSheet({ asset, onClose }: { asset: Asset | 'new'; onClose: () => void }) {
  const t = useT()
  const f = useFormat()
  const refresh = useInvalidateMoney()
  const isNew = asset === 'new'
  const [name, setName] = useState(isNew ? '' : asset.name)
  const [kind, setKind] = useState<AssetKind>(isNew ? 'property' : asset.kind)
  const [value, setValue] = useState(isNew ? '' : cents(asset.value))
  const [date, setDate] = useState(todayLocal())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    const amount = parseAmount(value, t.locale)
    if (!name.trim() || !amount) return setError(t('errors.required'))
    setBusy(true)
    try {
      if (isNew) {
        await api('/api/wealth/assets', { json: { name: name.trim(), kind, value: amount, date } })
      } else {
        const changed = amount !== asset.value
        await api(`/api/wealth/assets/${asset.id}`, {
          method: 'PATCH',
          json: { name: name.trim(), kind, ...(changed ? { value: amount, date } : {}) },
        })
      }
      await refresh()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (isNew) return
    setBusy(true)
    try {
      await api(`/api/wealth/assets/${asset.id}`, { method: 'DELETE' })
      await refresh()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const history = isNew ? [] : asset.history.slice(-5).reverse()

  return (
    <>
      <Sheet open onOpenChange={(open) => !open && onClose()} title={isNew ? t('wealth.new') : asset.name}>
        <form className={s.form} onSubmit={save} noValidate>
          <Field label={t('wealth.name')} placeholder={t('wealth.namePlaceholder')} value={name} onChange={(e) => setName(e.target.value)} autoFocus={isNew} />
          {isNew && isDebtKind(kind) ? <AlreadyThere name={name} /> : null}
          <Select label={t('wealth.kind')} value={kind} onChange={(e) => setKind(e.target.value as AssetKind)}>
            <optgroup label={t('wealth.assets')}>
              {assetKinds.filter((k) => !isDebtKind(k)).map((k) => (
                <option key={k} value={k}>{t(`wealth.kind.${k}` as Key)}</option>
              ))}
            </optgroup>
            <optgroup label={t('wealth.debts')}>
              {assetKinds.filter(isDebtKind).map((k) => (
                <option key={k} value={k}>{t(`wealth.kind.${k}` as Key)}</option>
              ))}
            </optgroup>
          </Select>
          <div className={s.row}>
            <MoneyField label={isDebtKind(kind) ? t('wealth.owed') : t('wealth.value')} value={value} onChange={(e) => setValue(e.target.value)} error={error} />
            <Field label={t('wealth.asOf')} type="date" max={todayLocal()} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          {history.length > 1 ? (
            <ul className={s.history} aria-label={t('wealth.history')}>
              {history.map((h) => (
                <li key={h.date}>
                  <span>{f.day(h.date)}</span>
                  <span className="num">{f.money(h.value)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <Button type="submit" variant="primary" size="lg" block loading={busy}>
            {t('common.save')}
          </Button>
          {!isNew ? (
            <Button type="button" variant="ghost" block disabled={busy} onClick={() => setRemoving(true)}>
              {t('common.delete')}
            </Button>
          ) : null}
        </form>
      </Sheet>
      {!isNew ? (
        <ConfirmSheet
          open={removing}
          title={t('wealth.deleteTitle', { name: asset.name })}
          body={t('wealth.deleteBody')}
          confirmLabel={t('common.delete')}
          busy={busy}
          onConfirm={remove}
          onClose={() => setRemoving(false)}
        />
      ) : null}
    </>
  )
}

function AssetList({ title, assets, onOpen }: { title: string; assets: Asset[]; onOpen: (a: Asset) => void }) {
  const t = useT()
  const f = useFormat()
  if (!assets.length) return null
  return (
    <>
      <h3 className={s.group}>{title}</h3>
      <ul className={s.list}>
        {assets.map((a) => {
          const Icon = icons[a.kind]
          return (
            <li key={a.id}>
              <button type="button" className={s.row} onClick={() => onOpen(a)}>
                <span className={s.badge}>
                  <Icon size={17} strokeWidth={1.75} />
                </span>
                <span className={s.name}>
                  {a.name}
                  <span>{t('wealth.updated', { date: f.day(a.updatedAt) })}</span>
                </span>
                <span className={`num ${s.amount} ${a.debt ? s.debt : ''}`}>{f.money(a.debt ? -a.value : a.value)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

export function WealthPage() {
  const t = useT()
  const f = useFormat()
  const wealth = useWealth()
  const summary = useSummary(todayLocal().slice(0, 7))
  const [editing, setEditing] = useState<Asset | 'new' | null>(null)

  const data = wealth.data
  const assets = (data?.assets ?? []).filter((a) => !a.debt)
  const debts = (data?.assets ?? []).filter((a) => a.debt)
  const series = summary.data?.netWorth.series

  return (
    <>
      <PersonalHeader />
      <div className={s.page}>
        <Card className={s.hero}>
          <span className={s.label}>{t('dashboard.netWorth')}</span>
          <div className={`num ${s.big}`}>{data ? f.money(data.totals.total) : '—'}</div>
          {data ? (
            <dl className={s.parts}>
              <div>
                <dt>{t('wealth.partAccounts')}</dt>
                <dd className="num">{f.money(data.totals.accounts)}</dd>
              </div>
              {data.totals.goals ? (
                <div>
                  <dt>{t('wealth.partGoals')}</dt>
                  <dd className="num">{f.money(data.totals.goals)}</dd>
                </div>
              ) : null}
              <div>
                <dt>{t('wealth.partAssets')}</dt>
                <dd className="num">{f.money(data.totals.assets, { sign: data.totals.assets < 0 })}</dd>
              </div>
            </dl>
          ) : null}
          {series && series.some((p) => p.value !== series[0]!.value) ? (
            <AreaChart
              data={series.map((p) => ({ label: f.month(p.month), value: p.value }))}
              format={(v) => f.money(v)}
              formatAxis={f.compact}
              height={150}
              ariaLabel={t('dashboard.netWorth')}
            />
          ) : null}
        </Card>

        <Card
          title={t('wealth.title')}
          action={
            <Button size="sm" onClick={() => setEditing('new')}>
              <Plus size={14} />
              {t('wealth.new')}
            </Button>
          }
        >
          {wealth.isError ? <p className={s.empty}>{t('common.error')}</p> : null}
          <AssetList title={t('wealth.assets')} assets={assets} onOpen={setEditing} />
          <AssetList title={t('wealth.debts')} assets={debts} onOpen={setEditing} />
          {wealth.isSuccess && !data!.assets.length ? (
            <div className={s.blank}>
              <p>{t('wealth.none')}</p>
              <p className={s.sub}>{t('wealth.noneBody')}</p>
            </div>
          ) : null}
        </Card>

        <SharingCard />
      </div>
      {editing ? <AssetSheet key={editing === 'new' ? 'new' : editing.id} asset={editing} onClose={() => setEditing(null)} /> : null}
    </>
  )
}
