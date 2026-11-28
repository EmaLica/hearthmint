import { Hono } from 'hono'
import { todayLocal } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { accountBalance } from '../accounts/queries.ts'

// movimenti "di casa": tutto quello sui conti di famiglia (esclusi gli obiettivi) + spese personali segnate per la famiglia
const familyTx = `
  SELECT t.*, a.scope, a.name AS account_name FROM transactions t
  JOIN accounts a ON a.id = t.account_id
  WHERE t.kind != 'transfer'
    AND ((a.scope = 'family' AND a.id NOT IN (SELECT account_id FROM goals)) OR t.for_family = 1)`

export function familyRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  app.get('/summary', (c) => {
    const q = c.req.query('month')
    const month = q && /^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? q : todayLocal().slice(0, 7)

    const accounts = db
      .prepare(
        `SELECT id FROM accounts WHERE scope = 'family' AND archived = 0
         AND id NOT IN (SELECT account_id FROM goals)`,
      )
      .all() as { id: number }[]
    const balance = accounts.reduce((sum, a) => sum + accountBalance(db, a.id), 0)

    const byMember = db
      .prepare(
        `SELECT u.id AS userId, u.name, u.color, sum(f.amount) AS amount
         FROM (${familyTx}) f JOIN users u ON u.id = f.created_by
         WHERE f.kind = 'expense' AND substr(f.date, 1, 7) = ?
         GROUP BY u.id ORDER BY amount DESC`,
      )
      .all(month) as { userId: number; name: string; color: string; amount: number }[]

    const byCategory = db
      .prepare(
        `SELECT coalesce(c.name, '') AS name, coalesce(c.color, '#8a8f98') AS color, sum(f.amount) AS amount
         FROM (${familyTx}) f LEFT JOIN categories c ON c.id = f.category_id
         WHERE f.kind = 'expense' AND substr(f.date, 1, 7) = ?
         GROUP BY lower(coalesce(c.name, '')) ORDER BY amount DESC`,
      )
      .all(month)

    const feed = db
      .prepare(
        `SELECT f.id, f.kind, f.amount, f.date, f.note,
                c.name AS categoryName, c.icon AS categoryIcon, c.color AS categoryColor,
                u.id AS userId, u.name AS userName, u.color AS userColor,
                CASE WHEN f.scope = 'family' THEN f.account_name END AS accountName
         FROM (${familyTx}) f
         JOIN users u ON u.id = f.created_by
         LEFT JOIN categories c ON c.id = f.category_id
         ORDER BY f.date DESC, f.created_at DESC LIMIT 20`,
      )
      .all() as Record<string, unknown>[]

    return c.json({
      month,
      balance,
      spent: byMember.reduce((s, m) => s + m.amount, 0),
      byMember,
      byCategory,
      feed: feed.map(({ userId, userName, userColor, ...rest }) => ({
        ...rest,
        user: { id: userId, name: userName, color: userColor },
      })),
    })
  })

  return app
}
