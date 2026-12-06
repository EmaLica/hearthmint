import { Hono } from 'hono'
import { z } from 'zod'
import { todayLocal } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import type { User } from '../auth/sessions.ts'
import { accountBalance, canAccessAccount, ownsPersonalAccount } from '../accounts/queries.ts'
import { insertTransaction, rawTransaction } from '../transactions/queries.ts'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const goalInput = z.object({
  name: z.string().trim().min(1).max(60),
  target: z.number().int().positive(),
  dueDate: isoDate.optional(),
  scope: z.enum(['family', 'personal']).default('family'),
})

const goalPatch = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  target: z.number().int().positive().optional(),
  dueDate: isoDate.nullable().optional(),
})

const moveInput = z.object({
  id: z.uuid().optional(),
  accountId: z.number().int().positive(),
  amount: z.number().int().positive(),
  date: isoDate.optional(),
})

type Scope = 'family' | 'personal'
type GoalRow = {
  id: number
  name: string
  target: number
  dueDate: string | null
  accountId: number
  scope: Scope
  createdBy: number
}

const goalColumns = `id, name, target, due_date AS dueDate, account_id AS accountId, scope, created_by AS createdBy`

function findGoal(db: DB, id: number) {
  return db.prepare(`SELECT ${goalColumns} FROM goals WHERE id = ? AND archived = 0`).get(id) as GoalRow | undefined
}

// gli obiettivi personali li vede solo chi li ha creati, quelli di famiglia tutti
function visible(goal: GoalRow | undefined, user: User): goal is GoalRow {
  return !!goal && (goal.scope === 'family' || goal.createdBy === user.id)
}

function canManage(goal: GoalRow, user: User) {
  return goal.createdBy === user.id || (goal.scope === 'family' && user.role === 'admin')
}

export function listGoals(db: DB, userId: number, scope: Scope = 'family') {
  const goals = db
    .prepare(
      `SELECT ${goalColumns} FROM goals
       WHERE archived = 0 AND scope = :scope AND (scope = 'family' OR created_by = :userId) ORDER BY id`,
    )
    .all({ scope, userId }) as GoalRow[]
  const contributions = db.prepare(
    `SELECT t.amount, t.date, u.id AS userId, u.name, u.color FROM transactions t
     JOIN users u ON u.id = t.created_by
     WHERE t.kind = 'transfer' AND t.transfer_account_id = ? ORDER BY t.date DESC, t.created_at DESC`,
  )
  return goals.map(({ accountId, ...g }) => ({
    ...g,
    saved: accountBalance(db, accountId),
    contributions:
      g.scope === 'family'
        ? (contributions.all(accountId) as { amount: number; date: string; userId: number; name: string; color: string }[]).map(
            (c) => ({ amount: c.amount, date: c.date, user: { id: c.userId, name: c.name, color: c.color } }),
          )
        : [],
  }))
}

export function goalRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  const view = (goal: GoalRow, userId: number) => listGoals(db, userId, goal.scope).find((g) => g.id === goal.id)

  app.get('/', (c) => c.json(listGoals(db, c.get('user').id, c.req.query('scope') === 'personal' ? 'personal' : 'family')))

  app.post('/', async (c) => {
    const parsed = goalInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { name, target, dueDate, scope } = parsed.data
    const me = c.get('user').id
    const now = new Date().toISOString()
    const id = tx(db, () => {
      const acc = db
        .prepare(`INSERT INTO accounts (name, kind, scope, created_at) VALUES (?, 'savings', ?, ?)`)
        .run(name, scope, now)
      if (scope === 'personal') {
        db.prepare('INSERT INTO account_owners (account_id, user_id) VALUES (?, ?)').run(acc.lastInsertRowid, me)
      }
      return Number(
        db
          .prepare('INSERT INTO goals (name, target, due_date, account_id, created_by, created_at, scope) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(name, target, dueDate ?? null, acc.lastInsertRowid, me, now, scope).lastInsertRowid,
      )
    })
    return c.json(view(findGoal(db, id)!, me), 201)
  })

  app.patch('/:id', async (c) => {
    const user = c.get('user')
    const goal = findGoal(db, Number(c.req.param('id')))
    if (!visible(goal, user)) return c.json({ error: 'not_found' }, 404)
    if (!canManage(goal, user)) return c.json({ error: 'forbidden' }, 403)
    const parsed = goalPatch.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { name, target, dueDate } = parsed.data
    db.prepare(
      `UPDATE goals SET name = coalesce(?, name), target = coalesce(?, target),
       due_date = CASE WHEN ? THEN ? ELSE due_date END WHERE id = ?`,
    ).run(name ?? null, target ?? null, dueDate !== undefined ? 1 : 0, dueDate ?? null, goal.id)
    return c.json(view(findGoal(db, goal.id)!, user.id))
  })

  app.post('/:id/contribute', async (c) => {
    const user = c.get('user')
    const me = user.id
    const goal = findGoal(db, Number(c.req.param('id')))
    if (!visible(goal, user)) return c.json({ error: 'not_found' }, 404)
    const parsed = moveInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { id, accountId, amount, date } = parsed.data
    if (id) {
      const prev = rawTransaction(db, id)
      if (prev) {
        const same = prev.createdBy === me && prev.transferAccountId === goal.accountId && prev.amount === amount
        return same ? c.json(view(goal, me), 200) : c.json({ error: 'conflict' }, 409)
      }
    }
    const allowed = goal.scope === 'personal' ? ownsPersonalAccount(db, me, accountId) : canAccessAccount(db, me, accountId)
    if (!allowed) return c.json({ error: 'account_not_found' }, 404)
    insertTransaction(db, me, {
      id,
      kind: 'transfer',
      amount,
      accountId,
      transferAccountId: goal.accountId,
      date: date ?? todayLocal(),
      note: goal.name,
    })
    return c.json(view(goal, me), 201)
  })

  // riporta soldi dall'obiettivo su un tuo conto personale
  app.post('/:id/withdraw', async (c) => {
    const user = c.get('user')
    const me = user.id
    const goal = findGoal(db, Number(c.req.param('id')))
    if (!visible(goal, user)) return c.json({ error: 'not_found' }, 404)
    if (!canManage(goal, user)) return c.json({ error: 'forbidden' }, 403)
    const parsed = moveInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { id, accountId, amount, date } = parsed.data
    if (id) {
      const prev = rawTransaction(db, id)
      if (prev) {
        const same = prev.createdBy === me && prev.accountId === goal.accountId && prev.amount === amount
        return same ? c.json(view(goal, me), 200) : c.json({ error: 'conflict' }, 409)
      }
    }
    if (!ownsPersonalAccount(db, me, accountId)) return c.json({ error: 'account_not_found' }, 404)
    if (amount > accountBalance(db, goal.accountId)) return c.json({ error: 'insufficient' }, 409)
    insertTransaction(db, me, {
      id,
      kind: 'transfer',
      amount,
      accountId: goal.accountId,
      transferAccountId: accountId,
      date: date ?? todayLocal(),
      note: goal.name,
    })
    return c.json(view(goal, me), 201)
  })

  // finché ci sono soldi dentro l'obiettivo non si archivia, sennò sparirebbero da tutte le viste
  app.delete('/:id', (c) => {
    const user = c.get('user')
    const goal = findGoal(db, Number(c.req.param('id')))
    if (!visible(goal, user)) return c.json({ error: 'not_found' }, 404)
    if (!canManage(goal, user)) return c.json({ error: 'forbidden' }, 403)
    if (accountBalance(db, goal.accountId) !== 0) return c.json({ error: 'not_empty' }, 409)
    db.prepare('UPDATE goals SET archived = 1 WHERE id = ?').run(goal.id)
    return c.json({ ok: true })
  })

  return app
}
