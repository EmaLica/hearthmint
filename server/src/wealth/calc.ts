import { isDebtKind, todayLocal, type AssetKind } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { listAccounts } from '../accounts/queries.ts'
import { listGoals } from '../goals/queries.ts'

type AssetRow = { id: number; name: string; kind: AssetKind; createdAt: string }
type Snapshot = { date: string; value: number }

export type AssetView = {
  id: number
  name: string
  kind: AssetKind
  debt: boolean
  value: number
  updatedAt: string
  history: Snapshot[]
}

// valore netto delle voci manuali alla data indicata: i debiti pesano in negativo
export function assetsAt(db: DB, userId: number, cutoff: string): number {
  const rows = db
    .prepare(
      `SELECT a.kind, (SELECT v.value FROM asset_values v
                       WHERE v.asset_id = a.id AND v.date <= :cutoff ORDER BY v.date DESC LIMIT 1) AS value
       FROM assets a WHERE a.user_id = :userId`,
    )
    .all({ userId, cutoff }) as { kind: AssetKind; value: number | null }[]
  return rows.reduce((sum, r) => sum + (r.value === null ? 0 : isDebtKind(r.kind) ? -r.value : r.value), 0)
}

export function assetView(db: DB, asset: AssetRow): AssetView {
  const history = db
    .prepare('SELECT date, value FROM asset_values WHERE asset_id = ? ORDER BY date')
    .all(asset.id) as Snapshot[]
  const today = todayLocal()
  const latest = history.filter((h) => h.date <= today).at(-1) ?? history[0]!
  return {
    id: asset.id,
    name: asset.name,
    kind: asset.kind,
    debt: isDebtKind(asset.kind),
    value: latest.value,
    updatedAt: latest.date,
    history,
  }
}

export function findAsset(db: DB, userId: number, id: number) {
  return db
    .prepare('SELECT id, name, kind, created_at AS createdAt FROM assets WHERE id = ? AND user_id = ?')
    .get(id, userId) as AssetRow | undefined
}

export function listAssets(db: DB, userId: number): AssetView[] {
  const rows = db
    .prepare('SELECT id, name, kind, created_at AS createdAt FROM assets WHERE user_id = ? ORDER BY id')
    .all(userId) as AssetRow[]
  return rows.map((r) => assetView(db, r))
}

// quadro di oggi: conti, soldi negli obiettivi personali, voci manuali
export function wealthOverview(db: DB, userId: number) {
  const accounts = listAccounts(db, userId)
    .filter((a) => a.scope === 'personal' && !a.archived)
    .map(({ id, name, kind, balance }) => ({ id, name, kind, balance }))
  const goals = listGoals(db, userId, 'personal').reduce((sum, g) => sum + g.saved, 0)
  const assets = listAssets(db, userId).filter((a) => !a.debt || a.value > 0)
  const accountsTotal = accounts.reduce((sum, a) => sum + a.balance, 0)
  const assetsTotal = assets.reduce((sum, a) => sum + (a.debt ? -a.value : a.value), 0)
  return {
    accounts,
    goals,
    assets,
    totals: { accounts: accountsTotal, goals, assets: assetsTotal, total: accountsTotal + goals + assetsTotal },
  }
}
