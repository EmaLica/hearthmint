import { Hono } from 'hono'
import { z } from 'zod'
import { todayLocal } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { myAccountsSql } from '../accounts/queries.ts'

const budgetInput = z.object({ amount: z.number().int().positive().max(100_000_000) })

export function budgetRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  app.get('/', (c) => {
    const userId = c.get('user').id
    const q = c.req.query('month')
    const month = q && /^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? q : todayLocal().slice(0, 7)

    const items = db
      .prepare(
        `SELECT c.id AS categoryId, c.name, c.color, c.icon, b.amount,
                coalesce((SELECT sum(t.amount) FROM transactions t
                          WHERE t.kind = 'expense' AND t.category_id = c.id
                            AND t.account_id IN (${myAccountsSql})
                            AND substr(t.date, 1, 7) = :month), 0) AS spent
         FROM budgets b JOIN categories c ON c.id = b.category_id
         WHERE b.user_id = :userId AND c.archived = 0
         ORDER BY c.sort, c.id`,
      )
      .all({ userId, month }) as { categoryId: number; name: string; color: string; icon: string; amount: number; spent: number }[]

    const { total } = db
      .prepare(
        `SELECT coalesce(sum(amount), 0) AS total FROM transactions
         WHERE kind = 'expense' AND account_id IN (${myAccountsSql}) AND substr(date, 1, 7) = :month`,
      )
      .get({ userId, month }) as { total: number }
    const budgeted = items.reduce((sum, i) => sum + i.spent, 0)

    return c.json({ month, items, otherSpent: total - budgeted })
  })

  app.put('/:categoryId', async (c) => {
    const userId = c.get('user').id
    const categoryId = Number(c.req.param('categoryId'))
    const parsed = budgetInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const category = db
      .prepare(`SELECT id FROM categories WHERE id = ? AND user_id = ? AND kind = 'expense' AND archived = 0`)
      .get(categoryId, userId)
    if (!category) return c.json({ error: 'not_found' }, 404)
    db.prepare(
      `INSERT INTO budgets (user_id, category_id, amount) VALUES (?, ?, ?)
       ON CONFLICT (user_id, category_id) DO UPDATE SET amount = excluded.amount`,
    ).run(userId, categoryId, parsed.data.amount)
    return c.json({ categoryId, amount: parsed.data.amount })
  })

  app.delete('/:categoryId', (c) => {
    const res = db
      .prepare('DELETE FROM budgets WHERE user_id = ? AND category_id = ?')
      .run(c.get('user').id, Number(c.req.param('categoryId')))
    return res.changes ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404)
  })

  return app
}
