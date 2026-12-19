import { Hono } from 'hono'
import { z } from 'zod'
import { addMonths, isoDate, todayLocal } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { canAccessAccount } from '../accounts/queries.ts'
import { insertTransaction } from '../transactions/queries.ts'

const recurrences = ['none', 'monthly', 'quarterly', 'semiannual', 'annual'] as const
const step: Record<(typeof recurrences)[number], number> = { none: 0, monthly: 1, quarterly: 3, semiannual: 6, annual: 12 }

const deadlineInput = z.object({
  name: z.string().trim().min(1).max(60),
  amount: z.number().int().positive(),
  dueDate: isoDate,
  recurrence: z.enum(recurrences).default('none'),
  kind: z.enum(['car', 'home', 'tax', 'insurance', 'health', 'other']).default('other'),
  responsibleId: z.number().int().positive().nullable().optional(),
  remindDays: z.number().int().min(0).max(60).default(7),
})

const payInput = z.object({
  dueDate: isoDate,
  accountId: z.number().int().positive(),
  amount: z.number().int().positive().optional(),
  date: isoDate.optional(),
})

export type Deadline = {
  id: number
  name: string
  amount: number
  dueDate: string
  recurrence: (typeof recurrences)[number]
  anchorDay: number
  kind: string
  responsibleId: number | null
  remindDays: number
  done: boolean
}

const columns = `id, name, amount, due_date AS dueDate, recurrence, anchor_day AS anchorDay, kind,
  responsible_id AS responsibleId, remind_days AS remindDays, done`

export function getDeadline(db: DB, id: number): Deadline | undefined {
  const row = db.prepare(`SELECT ${columns} FROM deadlines WHERE id = ?`).get(id) as
    | (Omit<Deadline, 'done'> & { done: number })
    | undefined
  return row && { ...row, done: !!row.done }
}

export function listDeadlines(db: DB, includeDone = false): Deadline[] {
  const rows = db
    .prepare(`SELECT ${columns} FROM deadlines ${includeDone ? '' : 'WHERE done = 0'} ORDER BY due_date, id`)
    .all() as (Omit<Deadline, 'done'> & { done: number })[]
  return rows.map((r) => ({ ...r, done: !!r.done }))
}

const userExists = (db: DB, id: number) => !!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)

export function deadlineRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  app.get('/', (c) => c.json(listDeadlines(db, c.req.query('all') === '1')))

  app.post('/', async (c) => {
    const parsed = deadlineInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const d = parsed.data
    if (d.responsibleId && !userExists(db, d.responsibleId)) return c.json({ error: 'unknown_user' }, 400)
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO deadlines (name, amount, due_date, recurrence, anchor_day, kind, responsible_id, remind_days,
           created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        d.name,
        d.amount,
        d.dueDate,
        d.recurrence,
        Number(d.dueDate.slice(8, 10)),
        d.kind,
        d.responsibleId ?? null,
        d.remindDays,
        c.get('user').id,
        new Date().toISOString(),
      )
    return c.json(getDeadline(db, Number(lastInsertRowid)), 201)
  })

  app.patch('/:id', async (c) => {
    const current = getDeadline(db, Number(c.req.param('id')))
    if (!current) return c.json({ error: 'not_found' }, 404)
    const parsed = deadlineInput.partial().safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const d = { ...current, ...parsed.data }
    if (parsed.data.responsibleId && !userExists(db, parsed.data.responsibleId)) return c.json({ error: 'unknown_user' }, 400)
    db.prepare(
      `UPDATE deadlines SET name = ?, amount = ?, due_date = ?, recurrence = ?, anchor_day = ?, kind = ?,
         responsible_id = ?, remind_days = ? WHERE id = ?`,
    ).run(
      d.name,
      d.amount,
      d.dueDate,
      d.recurrence,
      parsed.data.dueDate ? Number(d.dueDate.slice(8, 10)) : current.anchorDay,
      d.kind,
      d.responsibleId ?? null,
      d.remindDays,
      current.id,
    )
    return c.json(getDeadline(db, current.id))
  })

  app.delete('/:id', (c) => {
    const { changes } = db.prepare('DELETE FROM deadlines WHERE id = ?').run(Number(c.req.param('id')))
    return changes ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404)
  })

  app.post('/:id/pay', async (c) => {
    const me = c.get('user').id
    const d = getDeadline(db, Number(c.req.param('id')))
    if (!d || d.done) return c.json({ error: 'not_found' }, 404)
    const parsed = payInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { accountId, amount, date } = parsed.data
    if (!canAccessAccount(db, me, accountId)) return c.json({ error: 'account_not_found' }, 404)
    const scope = (db.prepare('SELECT scope FROM accounts WHERE id = ?').get(accountId) as { scope: string }).scope

    const transaction = tx(db, () => {
      const next = d.recurrence === 'none' ? d.dueDate : addMonths(d.dueDate, step[d.recurrence], d.anchorDay)
      const { changes } = db
        .prepare('UPDATE deadlines SET due_date = ?, done = ? WHERE id = ? AND due_date = ? AND done = 0')
        .run(next, d.recurrence === 'none' ? 1 : 0, d.id, parsed.data.dueDate)
      if (!changes) return null
      const t = insertTransaction(db, me, {
        kind: 'expense',
        amount: amount ?? d.amount,
        accountId,
        date: date ?? todayLocal(),
        note: d.name,
        forFamily: scope === 'personal',
      })
      return t
    })
    if (!transaction) return c.json({ error: 'already_paid' }, 409)
    return c.json({ deadline: getDeadline(db, d.id), transaction }, 201)
  })

  return app
}
