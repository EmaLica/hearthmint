import { Hono } from 'hono'
import { z } from 'zod'
import { assetInput, isDebtKind, isoDate, todayLocal } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { accountAllowed, categoryAllowed } from '../payments/routes.ts'
import { insertTransaction } from '../transactions/queries.ts'
import { assetView, findAsset, wealthOverview } from './calc.ts'

const assetPatch = assetInput.partial()
const debtPayment = z.object({
  amount: z.number().int().positive(),
  accountId: z.number().int().positive(),
  categoryId: z.number().int().positive().nullable().optional(),
  date: isoDate.optional(),
})

export function wealthRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  app.get('/', (c) => c.json(wealthOverview(db, c.get('user').id)))

  const saveValue = (assetId: number | bigint, date: string, value: number) =>
    db
      .prepare(
        `INSERT INTO asset_values (asset_id, date, value) VALUES (?, ?, ?)
         ON CONFLICT (asset_id, date) DO UPDATE SET value = excluded.value`,
      )
      .run(assetId, date, value)

  app.post('/assets', async (c) => {
    const parsed = assetInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const me = c.get('user').id
    const { name, kind, value, date } = parsed.data
    const id = tx(db, () => {
      const { lastInsertRowid } = db
        .prepare('INSERT INTO assets (user_id, name, kind, created_at) VALUES (?, ?, ?, ?)')
        .run(me, name, kind, new Date().toISOString())
      saveValue(lastInsertRowid, date ?? todayLocal(), value)
      return Number(lastInsertRowid)
    })
    return c.json(assetView(db, findAsset(db, me, id)!), 201)
  })

  app.patch('/assets/:id', async (c) => {
    const me = c.get('user').id
    const asset = findAsset(db, me, Number(c.req.param('id')))
    if (!asset) return c.json({ error: 'not_found' }, 404)
    const parsed = assetPatch.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { name, kind, value, date } = parsed.data
    tx(db, () => {
      db.prepare('UPDATE assets SET name = coalesce(?, name), kind = coalesce(?, kind) WHERE id = ?').run(
        name ?? null,
        kind ?? null,
        asset.id,
      )
      if (value !== undefined) saveValue(asset.id, date ?? todayLocal(), value)
    })
    return c.json(assetView(db, findAsset(db, me, asset.id)!))
  })

  app.post('/assets/:id/pay', async (c) => {
    const me = c.get('user').id
    const asset = findAsset(db, me, Number(c.req.param('id')))
    if (!asset || !isDebtKind(asset.kind)) return c.json({ error: 'not_found' }, 404)
    const parsed = debtPayment.safeParse(await c.req.json().catch(() => null))
    const today = todayLocal()
    if (!parsed.success || (parsed.data.date ?? today) > today) return c.json({ error: 'invalid' }, 400)
    const { amount, accountId, categoryId, date = today } = parsed.data
    const debt = assetView(db, asset)
    if (amount > debt.value) return c.json({ error: 'too_much' }, 400)
    if (!accountAllowed(db, me, accountId)) return c.json({ error: 'account_not_found' }, 404)
    if (!categoryAllowed(db, me, categoryId)) return c.json({ error: 'category_not_found' }, 404)
    // un pagamento retrodatato non riscrive i valori già registrati dopo
    const valueDate = date > debt.updatedAt ? date : debt.updatedAt
    tx(db, () => {
      const t = insertTransaction(db, me, { kind: 'expense', amount, accountId, categoryId, date, note: asset.name })
      saveValue(asset.id, valueDate, debt.value - amount)
      db.prepare('INSERT INTO debt_payments (transaction_id, asset_id, amount, value_date) VALUES (?, ?, ?, ?)')
        .run(t.id, asset.id, amount, valueDate)
    })
    return c.json({ ok: true })
  })

  app.delete('/assets/:id', (c) => {
    const res = db
      .prepare('DELETE FROM assets WHERE id = ? AND user_id = ?')
      .run(Number(c.req.param('id')), c.get('user').id)
    return res.changes ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404)
  })

  return app
}
