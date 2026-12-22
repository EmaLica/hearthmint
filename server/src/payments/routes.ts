import { Hono } from 'hono'
import { z } from 'zod'
import { addDays, addMonths, isoDate, todayLocal } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { canAccessAccount } from '../accounts/queries.ts'
import { insertTransaction } from '../transactions/queries.ts'

const recurrences = ['none', 'monthly', 'quarterly', 'semiannual', 'annual'] as const
const bookingModes = ['immediate', 'on_payment'] as const
const step: Record<(typeof recurrences)[number], number> = {
  none: 0,
  monthly: 1,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
}
const fields = {
  name: z.string().trim().min(1).max(80),
  amount: z.number().int().positive().max(100_000_000_000),
  dueDate: isoDate,
  accountId: z.number().int().positive().optional(),
  categoryId: z.number().int().positive().nullable().optional(),
}
const input = z.object({
  ...fields,
  recurrence: z.enum(recurrences).default('none'),
  bookingMode: z.enum(bookingModes).default('on_payment'),
})
const patchInput = z.object({
  ...fields,
  recurrence: z.enum(recurrences),
  bookingMode: z.enum(bookingModes),
}).partial()
const payInput = z.object({
  occurrenceId: z.number().int().positive(),
  accountId: z.number().int().positive().optional(),
  categoryId: z.number().int().positive().nullable().optional(),
  amount: z.number().int().positive().max(100_000_000_000).optional(),
  date: isoDate.optional(),
})

type Payment = {
  id: number
  userId: number
  name: string
  amount: number
  recurrence: (typeof recurrences)[number]
  anchorDay: number
  bookingMode: (typeof bookingModes)[number]
  accountId: number | null
  categoryId: number | null
  active: number
  createdAt: string
  dueDate: string
  occurrenceId: number
  occurrenceAmount: number
  status: 'pending' | 'paid' | 'cancelled'
  transactionId: string | null
}

const columns = `p.id, p.user_id AS userId, p.name, p.amount, p.recurrence, p.anchor_day AS anchorDay,
  p.booking_mode AS bookingMode, p.account_id AS accountId, p.category_id AS categoryId,
  p.active, p.created_at AS createdAt, o.due_date AS dueDate, o.id AS occurrenceId,
  o.amount AS occurrenceAmount, o.status, o.transaction_id AS transactionId`

function getPayment(db: DB, userId: number, id: number) {
  return db.prepare(
    `SELECT ${columns} FROM personal_payments p
     JOIN personal_payment_occurrences o ON o.id = (
       SELECT id FROM personal_payment_occurrences WHERE payment_id = p.id ORDER BY id DESC LIMIT 1
     )
     WHERE p.user_id = ? AND p.id = ?`,
  ).get(userId, id) as Payment | undefined
}

function listPayments(db: DB, userId: number) {
  return db.prepare(
    `SELECT ${columns} FROM personal_payments p
     JOIN personal_payment_occurrences o ON o.id = (
       SELECT id FROM personal_payment_occurrences WHERE payment_id = p.id ORDER BY id DESC LIMIT 1
     )
     WHERE p.user_id = ? AND p.active = 1 ORDER BY o.due_date, p.id`,
  ).all(userId) as Payment[]
}

export function accountAllowed(db: DB, userId: number, accountId: number) {
  if (!canAccessAccount(db, userId, accountId)) return false
  return !!db.prepare("SELECT 1 FROM accounts WHERE id = ? AND scope = 'personal'").get(accountId)
}

export function categoryAllowed(db: DB, userId: number, categoryId: number | null | undefined) {
  if (!categoryId) return true
  return !!db.prepare("SELECT 1 FROM categories WHERE id = ? AND user_id = ? AND kind = 'expense'")
    .get(categoryId, userId)
}

function validateRefs(db: DB, userId: number, data: z.infer<typeof input>) {
  if (data.bookingMode === 'immediate' && !data.accountId) return 'account_required'
  if (data.accountId && !accountAllowed(db, userId, data.accountId)) return 'account_not_found'
  if (!categoryAllowed(db, userId, data.categoryId)) return 'category_not_found'
  return null
}

// scadenze e debiti pagati negli ultimi due mesi
function listPaid(db: DB, userId: number) {
  return db.prepare(
    `SELECT t.id, p.name, t.amount, t.date, t.created_at AS createdAt
     FROM personal_payment_occurrences o
     JOIN personal_payments p ON p.id = o.payment_id
     JOIN transactions t ON t.id = o.transaction_id
     WHERE p.user_id = :userId AND o.status = 'paid' AND t.date >= :since
     UNION ALL
     SELECT t.id, a.name, t.amount, t.date, t.created_at
     FROM debt_payments d
     JOIN assets a ON a.id = d.asset_id
     JOIN transactions t ON t.id = d.transaction_id
     WHERE a.user_id = :userId AND t.date >= :since
     ORDER BY 4 DESC, 5 DESC LIMIT 30`,
  ).all({ userId, since: addDays(todayLocal(), -60) })
}

export function paymentRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  app.get('/', (c) => c.json(listPayments(db, c.get('user').id)))

  app.get('/history', (c) => c.json(listPaid(db, c.get('user').id)))

  app.post('/', async (c) => {
    const me = c.get('user').id
    const parsed = input.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const p = parsed.data
    const problem = validateRefs(db, me, p)
    if (problem) return c.json({ error: problem }, problem === 'account_not_found' || problem === 'category_not_found' ? 404 : 400)
    const now = new Date().toISOString()
    const created = tx(db, () => {
      const { lastInsertRowid } = db.prepare(
        `INSERT INTO personal_payments (user_id, name, amount, due_date, recurrence, anchor_day,
          booking_mode, account_id, category_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(me, p.name, p.amount, p.dueDate, p.recurrence, Number(p.dueDate.slice(8, 10)), p.bookingMode,
        p.accountId ?? null, p.categoryId ?? null, now, now)
      const paymentId = Number(lastInsertRowid)
      const occurrence = db.prepare(
        `INSERT INTO personal_payment_occurrences (payment_id, due_date, amount, status, created_at)
         VALUES (?, ?, ?, 'pending', ?)`,
      ).run(paymentId, p.dueDate, p.amount, now)
      const occurrenceId = Number(occurrence.lastInsertRowid)
      if (p.bookingMode === 'immediate') {
        const transaction = insertTransaction(db, me, {
          kind: 'expense', amount: p.amount, accountId: p.accountId!, categoryId: p.categoryId,
          date: todayLocal(), note: p.name,
        })
        db.prepare('UPDATE personal_payment_occurrences SET transaction_id = ? WHERE id = ?')
          .run(transaction.id, occurrenceId)
      }
      return getPayment(db, me, paymentId)
    })
    return c.json(created, 201)
  })

  app.patch('/:id', async (c) => {
    const me = c.get('user').id
    const id = Number(c.req.param('id'))
    const current = getPayment(db, me, id)
    if (!current || !current.active || current.status !== 'pending') return c.json({ error: 'not_found' }, 404)
    const parsed = patchInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const p = {
      name: parsed.data.name ?? current.name,
      amount: parsed.data.amount ?? current.amount,
      dueDate: parsed.data.dueDate ?? current.dueDate,
      recurrence: parsed.data.recurrence ?? current.recurrence,
      bookingMode: parsed.data.bookingMode ?? current.bookingMode,
      accountId: parsed.data.accountId ?? current.accountId ?? undefined,
      categoryId: parsed.data.categoryId === undefined ? current.categoryId ?? undefined : parsed.data.categoryId ?? undefined,
    }
    const problem = validateRefs(db, me, p)
    if (problem) return c.json({ error: problem }, problem === 'account_not_found' || problem === 'category_not_found' ? 404 : 400)
    tx(db, () => {
      db.prepare(
        `UPDATE personal_payments SET name = ?, amount = ?, due_date = ?, recurrence = ?, anchor_day = ?,
           booking_mode = ?, account_id = ?, category_id = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      ).run(p.name, p.amount, p.dueDate, p.recurrence, Number(p.dueDate.slice(8, 10)), p.bookingMode,
        p.accountId ?? null, p.categoryId ?? null, new Date().toISOString(), id, me)
      db.prepare('UPDATE personal_payment_occurrences SET due_date = ?, amount = ? WHERE id = ? AND status = \'pending\'')
        .run(p.dueDate, p.amount, current.occurrenceId)
      if (current.transactionId && p.bookingMode === 'immediate') {
        db.prepare(`UPDATE transactions SET amount = ?, account_id = ?, category_id = ?, note = ?, updated_at = ? WHERE id = ?`)
          .run(p.amount, p.accountId!, p.categoryId ?? null, p.name, new Date().toISOString(), current.transactionId)
      } else if (current.transactionId) {
        db.prepare('DELETE FROM transactions WHERE id = ?').run(current.transactionId)
        db.prepare('UPDATE personal_payment_occurrences SET transaction_id = NULL WHERE id = ?').run(current.occurrenceId)
      } else if (p.bookingMode === 'immediate') {
        const transaction = insertTransaction(db, me, {
          kind: 'expense', amount: p.amount, accountId: p.accountId!, categoryId: p.categoryId,
          date: todayLocal(), note: p.name,
        })
        db.prepare('UPDATE personal_payment_occurrences SET transaction_id = ? WHERE id = ?')
          .run(transaction.id, current.occurrenceId)
      }
    })
    return c.json(getPayment(db, me, id))
  })

  app.post('/:id/pay', async (c) => {
    const me = c.get('user').id
    const id = Number(c.req.param('id'))
    const current = getPayment(db, me, id)
    if (!current) return c.json({ error: 'not_found' }, 404)
    const parsed = payInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const p = parsed.data
    const occurrence = db.prepare(
      'SELECT id, due_date AS dueDate, amount, status, transaction_id AS transactionId FROM personal_payment_occurrences WHERE id = ? AND payment_id = ?',
    ).get(p.occurrenceId, id) as { id: number; dueDate: string; amount: number; status: string; transactionId: string | null } | undefined
    if (!occurrence) return c.json({ error: 'not_found' }, 404)
    if (occurrence.status !== 'pending' || !current.active || occurrence.id !== current.occurrenceId) {
      return c.json({ error: 'already_paid' }, 409)
    }
    const accountId = p.accountId ?? current.accountId
    if (!accountId || !accountAllowed(db, me, accountId)) return c.json({ error: 'account_not_found' }, 404)
    const categoryId = p.categoryId === undefined ? current.categoryId : p.categoryId
    if (!categoryAllowed(db, me, categoryId)) return c.json({ error: 'category_not_found' }, 404)
    const amount = p.amount ?? occurrence.amount
    const date = p.date ?? todayLocal()
    const now = new Date().toISOString()
    const done = tx(db, () => {
      const { changes } = db.prepare(
        `UPDATE personal_payment_occurrences SET status = 'paid', amount = ?, paid_at = ?
         WHERE id = ? AND status = 'pending'`,
      ).run(amount, now, occurrence.id)
      if (!changes) return false
      if (occurrence.transactionId) {
        db.prepare(`UPDATE transactions SET amount = ?, account_id = ?, category_id = ?, date = ?, updated_at = ? WHERE id = ?`)
          .run(amount, accountId, categoryId, date, now, occurrence.transactionId)
      } else {
        const transaction = insertTransaction(db, me, {
          kind: 'expense', amount, accountId, categoryId, date, note: current.name,
        })
        db.prepare('UPDATE personal_payment_occurrences SET transaction_id = ? WHERE id = ?')
          .run(transaction.id, occurrence.id)
      }
      db.prepare('UPDATE personal_payments SET account_id = ?, category_id = ?, updated_at = ? WHERE id = ?')
        .run(accountId, categoryId, now, id)
      if (current.recurrence !== 'none') {
        const dueDate = addMonths(occurrence.dueDate, step[current.recurrence], current.anchorDay)
        const result = db.prepare(
          `INSERT INTO personal_payment_occurrences (payment_id, due_date, amount, status, created_at)
           VALUES (?, ?, ?, 'pending', ?)`,
        ).run(id, dueDate, current.amount, now)
        if (current.bookingMode === 'immediate') {
          const transaction = insertTransaction(db, me, {
            kind: 'expense', amount: current.amount, accountId, categoryId,
            date: todayLocal(), note: current.name,
          })
          db.prepare('UPDATE personal_payment_occurrences SET transaction_id = ? WHERE id = ?')
            .run(transaction.id, Number(result.lastInsertRowid))
        }
      } else {
        db.prepare('UPDATE personal_payments SET active = 0, updated_at = ? WHERE id = ?').run(now, id)
      }
      return true
    })
    if (!done) return c.json({ error: 'already_paid' }, 409)
    return c.json({ ok: true })
  })

  app.delete('/:id', (c) => {
    const me = c.get('user').id
    const current = getPayment(db, me, Number(c.req.param('id')))
    if (!current || !current.active) return c.json({ error: 'not_found' }, 404)
    tx(db, () => {
      db.prepare('UPDATE personal_payments SET active = 0, updated_at = ? WHERE id = ?').run(new Date().toISOString(), current.id)
      db.prepare("UPDATE personal_payment_occurrences SET status = 'cancelled' WHERE id = ? AND status = 'pending'")
        .run(current.occurrenceId)
      if (current.transactionId) db.prepare('DELETE FROM transactions WHERE id = ?').run(current.transactionId)
    })
    return c.json({ ok: true })
  })

  return app
}
