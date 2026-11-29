import { Hono } from 'hono'
import { z } from 'zod'
import { todayLocal } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { accountBalance, canAccessAccount } from '../accounts/queries.ts'
import { insertTransaction, rawTransaction } from '../transactions/queries.ts'

const goalInput = z.object({
  name: z.string().trim().min(1).max(60),
  target: z.number().int().positive(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

const contributeInput = z.object({
  id: z.uuid().optional(),
  accountId: z.number().int().positive(),
  amount: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

type GoalRow = { id: number; name: string; target: number; dueDate: string | null; accountId: number }

export function listGoals(db: DB) {
  const goals = db
    .prepare(
      `SELECT id, name, target, due_date AS dueDate, account_id AS accountId FROM goals
       WHERE archived = 0 ORDER BY id`,
    )
    .all() as GoalRow[]
  const contributions = db.prepare(
    `SELECT t.amount, t.date, u.id AS userId, u.name, u.color FROM transactions t
     JOIN users u ON u.id = t.created_by
     WHERE t.kind = 'transfer' AND t.transfer_account_id = ? ORDER BY t.date DESC, t.created_at DESC`,
  )
  return goals.map(({ accountId, ...g }) => ({
    ...g,
    saved: accountBalance(db, accountId),
    contributions: (contributions.all(accountId) as { amount: number; date: string; userId: number; name: string; color: string }[]).map(
      (c) => ({ amount: c.amount, date: c.date, user: { id: c.userId, name: c.name, color: c.color } }),
    ),
  }))
}

export function goalRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  app.get('/', (c) => c.json(listGoals(db)))

  app.post('/', async (c) => {
    const parsed = goalInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { name, target, dueDate } = parsed.data
    const now = new Date().toISOString()
    const id = tx(db, () => {
      const acc = db
        .prepare(`INSERT INTO accounts (name, kind, scope, created_at) VALUES (?, 'savings', 'family', ?)`)
        .run(name, now)
      return Number(
        db
          .prepare('INSERT INTO goals (name, target, due_date, account_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(name, target, dueDate ?? null, acc.lastInsertRowid, c.get('user').id, now).lastInsertRowid,
      )
    })
    return c.json(listGoals(db).find((g) => g.id === id), 201)
  })

  app.post('/:id/contribute', async (c) => {
    const me = c.get('user').id
    const goal = db.prepare('SELECT id, name, account_id AS accountId FROM goals WHERE id = ? AND archived = 0').get(
      Number(c.req.param('id')),
    ) as { id: number; name: string; accountId: number } | undefined
    if (!goal) return c.json({ error: 'not_found' }, 404)
    const parsed = contributeInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { id, accountId, amount, date } = parsed.data
    if (id) {
      const prev = rawTransaction(db, id)
      if (prev) {
        const same = prev.createdBy === me && prev.transferAccountId === goal.accountId && prev.amount === amount
        return same ? c.json(listGoals(db).find((g) => g.id === goal.id), 200) : c.json({ error: 'conflict' }, 409)
      }
    }
    if (!canAccessAccount(db, me, accountId)) return c.json({ error: 'account_not_found' }, 404)
    insertTransaction(db, me, {
      id,
      kind: 'transfer',
      amount,
      accountId,
      transferAccountId: goal.accountId,
      date: date ?? todayLocal(),
      note: goal.name,
    })
    return c.json(listGoals(db).find((g) => g.id === goal.id), 201)
  })

  // finché ci sono soldi dentro l'obiettivo non si archivia, sennò sparirebbero da tutte le viste
  app.delete('/:id', (c) => {
    const user = c.get('user')
    const goal = db
      .prepare('SELECT id, account_id AS accountId, created_by AS createdBy FROM goals WHERE id = ? AND archived = 0')
      .get(Number(c.req.param('id'))) as { id: number; accountId: number; createdBy: number } | undefined
    if (!goal) return c.json({ error: 'not_found' }, 404)
    if (goal.createdBy !== user.id && user.role !== 'admin') return c.json({ error: 'forbidden' }, 403)
    if (accountBalance(db, goal.accountId) !== 0) return c.json({ error: 'not_empty' }, 409)
    db.prepare('UPDATE goals SET archived = 1 WHERE id = ?').run(goal.id)
    return c.json({ ok: true })
  })

  return app
}
