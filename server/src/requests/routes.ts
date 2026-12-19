import { Hono } from 'hono'
import { z } from 'zod'
import { todayLocal } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { canAccessAccount } from '../accounts/queries.ts'
import { insertTransaction } from '../transactions/queries.ts'

const requestInput = z.object({
  toUserId: z.number().int().positive(),
  amount: z.number().int().positive(),
  reason: z.string().trim().min(1).max(140),
  toAccountId: z.number().int().positive(),
})

const approveInput = z.object({ fromAccountId: z.number().int().positive() })

export type MoneyRequest = {
  id: number
  fromUser: { id: number; name: string; color: string }
  toUser: { id: number; name: string; color: string }
  amount: number
  reason: string
  status: 'pending' | 'approved' | 'declined' | 'cancelled'
  createdAt: string
  answeredAt: string | null
}

type Row = {
  id: number
  fromId: number
  fromName: string
  fromColor: string
  toId: number
  toName: string
  toColor: string
  amount: number
  reason: string
  status: MoneyRequest['status']
  createdAt: string
  answeredAt: string | null
  toAccountId: number
}

const select = `
  SELECT r.id, r.amount, r.reason, r.status, r.created_at AS createdAt, r.answered_at AS answeredAt,
         r.to_account_id AS toAccountId,
         f.id AS fromId, f.name AS fromName, f.color AS fromColor,
         t.id AS toId, t.name AS toName, t.color AS toColor
  FROM money_requests r JOIN users f ON f.id = r.from_user JOIN users t ON t.id = r.to_user`

const shape = (r: Row): MoneyRequest => ({
  id: r.id,
  fromUser: { id: r.fromId, name: r.fromName, color: r.fromColor },
  toUser: { id: r.toId, name: r.toName, color: r.toColor },
  amount: r.amount,
  reason: r.reason,
  status: r.status,
  createdAt: r.createdAt,
  answeredAt: r.answeredAt,
})

export type RequestEvents = {
  onCreated?: (r: MoneyRequest) => void
  onAnswered?: (r: MoneyRequest) => void
}

export function requestRoutes(db: DB, events: RequestEvents = {}) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  // solo chi chiede e chi riceve la richiesta la possono vedere
  const find = (id: number, userId: number) =>
    db.prepare(`${select} WHERE r.id = ? AND (r.from_user = ? OR r.to_user = ?)`).get(id, userId, userId) as Row | undefined

  app.get('/', (c) => {
    const me = c.get('user').id
    const rows = db.prepare(`${select} WHERE r.from_user = ? OR r.to_user = ? ORDER BY r.id DESC LIMIT 100`).all(me, me) as Row[]
    return c.json({
      received: rows.filter((r) => r.toId === me).map(shape),
      sent: rows.filter((r) => r.fromId === me).map(shape),
    })
  })

  app.post('/', async (c) => {
    const me = c.get('user').id
    const parsed = requestInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { toUserId, amount, reason, toAccountId } = parsed.data
    if (toUserId === me || !db.prepare('SELECT 1 FROM users WHERE id = ?').get(toUserId)) {
      return c.json({ error: 'unknown_user' }, 400)
    }
    const own = db
      .prepare(
        `SELECT 1 FROM accounts a JOIN account_owners o ON o.account_id = a.id
         WHERE a.id = ? AND a.scope = 'personal' AND o.user_id = ?`,
      )
      .get(toAccountId, me)
    if (!own) return c.json({ error: 'account_not_found' }, 404)

    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO money_requests (from_user, to_user, amount, reason, to_account_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(me, toUserId, amount, reason, toAccountId, new Date().toISOString())
    const created = shape(find(Number(lastInsertRowid), me)!)
    events.onCreated?.(created)
    return c.json(created, 201)
  })

  app.post('/:id/approve', async (c) => {
    const me = c.get('user').id
    const body = approveInput.safeParse(await c.req.json().catch(() => null))
    const r = find(Number(c.req.param('id')), me)
    if (!r || r.toId !== me) return c.json({ error: 'not_found' }, 404)
    if (!body.success) return c.json({ error: 'invalid' }, 400)
    if (!canAccessAccount(db, me, body.data.fromAccountId)) return c.json({ error: 'account_not_found' }, 404)
    // il conto di chi ha chiesto può essere stato archiviato o lasciato nel frattempo
    const stillTheirs = db
      .prepare(
        `SELECT 1 FROM accounts a JOIN account_owners o ON o.account_id = a.id
         WHERE a.id = ? AND a.scope = 'personal' AND a.archived = 0 AND o.user_id = ?`,
      )
      .get(r.toAccountId, r.fromId)
    if (!stillTheirs) return c.json({ error: 'recipient_account_gone' }, 409)

    const ok = tx(db, () => {
      const { changes } = db
        .prepare(`UPDATE money_requests SET status = 'approved', answered_at = ? WHERE id = ? AND status = 'pending'`)
        .run(new Date().toISOString(), r.id)
      if (!changes) return false
      const date = todayLocal()
      const out = insertTransaction(db, me, {
        kind: 'expense',
        amount: r.amount,
        accountId: body.data.fromAccountId,
        date,
        note: `${r.fromName}: ${r.reason}`,
      })
      const inn = insertTransaction(db, r.fromId, {
        kind: 'income',
        amount: r.amount,
        accountId: r.toAccountId,
        date,
        note: `${r.toName}: ${r.reason}`,
      })
      db.prepare('UPDATE money_requests SET from_tx_id = ?, to_tx_id = ? WHERE id = ?').run(out.id, inn.id, r.id)
      return true
    })
    if (!ok) return c.json({ error: 'not_pending' }, 409)
    const answered = shape(find(r.id, me)!)
    events.onAnswered?.(answered)
    return c.json(answered)
  })

  app.post('/:id/decline', (c) => {
    const me = c.get('user').id
    const r = find(Number(c.req.param('id')), me)
    if (!r || r.toId !== me) return c.json({ error: 'not_found' }, 404)
    const { changes } = db
      .prepare(`UPDATE money_requests SET status = 'declined', answered_at = ? WHERE id = ? AND status = 'pending'`)
      .run(new Date().toISOString(), r.id)
    if (!changes) return c.json({ error: 'not_pending' }, 409)
    const answered = shape(find(r.id, me)!)
    events.onAnswered?.(answered)
    return c.json(answered)
  })

  app.post('/:id/cancel', (c) => {
    const me = c.get('user').id
    const r = find(Number(c.req.param('id')), me)
    if (!r || r.fromId !== me) return c.json({ error: 'not_found' }, 404)
    const { changes } = db
      .prepare(`UPDATE money_requests SET status = 'cancelled', answered_at = ? WHERE id = ? AND status = 'pending'`)
      .run(new Date().toISOString(), r.id)
    return changes ? c.json({ ok: true }) : c.json({ error: 'not_pending' }, 409)
  })

  return app
}
