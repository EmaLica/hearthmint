import { Hono } from 'hono'
import { transactionInput, type TransactionInput } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import type { User } from '../auth/sessions.ts'
import { canAccessAccount } from '../accounts/queries.ts'
import { findTransaction, listTransactions, rawTransaction, type Transaction } from './queries.ts'

type Problem = { status: 400 | 404; error: string }

function check(db: DB, userId: number, t: TransactionInput, categoryOwner = userId): Problem | null {
  if (!canAccessAccount(db, userId, t.accountId)) return { status: 404, error: 'account_not_found' }
  if (t.kind === 'transfer') {
    if (!t.transferAccountId || !canAccessAccount(db, userId, t.transferAccountId)) {
      return { status: 404, error: 'account_not_found' }
    }
    if (t.categoryId) return { status: 400, error: 'transfer_without_category' }
  }
  if (t.categoryId) {
    const cat = db.prepare('SELECT kind FROM categories WHERE id = ? AND user_id = ?')
      .get(t.categoryId, categoryOwner) as
      | { kind: string }
      | undefined
    if (!cat) return { status: 400, error: 'unknown_category' }
    if (cat.kind !== t.kind) return { status: 400, error: 'category_kind_mismatch' }
  }
  return null
}

// per modificare serve accesso a entrambi i lati: chi vede solo il conto condiviso non tocca quello privato
function isFamilyAccount(db: DB, id: number | null) {
  return !!id && !!db.prepare(`SELECT 1 FROM accounts WHERE id = ? AND scope = 'family'`).get(id)
}

// sui conti di famiglia ognuno tocca solo quello che ha inserito lui, l'admin può correggere tutto
function editable(db: DB, user: User, id: string): Transaction | undefined {
  const t = findTransaction(db, user.id, id)
  if (!t) return undefined
  if (!canAccessAccount(db, user.id, t.accountId)) return undefined
  if (t.transferAccountId && !canAccessAccount(db, user.id, t.transferAccountId)) return undefined
  const family = isFamilyAccount(db, t.accountId) || isFamilyAccount(db, t.transferAccountId)
  if (family && t.createdBy !== user.id && user.role !== 'admin') return undefined
  return t
}

function sameContent(a: Transaction, b: TransactionInput) {
  return (
    a.kind === b.kind &&
    a.amount === b.amount &&
    a.accountId === b.accountId &&
    a.transferAccountId === (b.transferAccountId ?? null) &&
    a.categoryId === (b.categoryId ?? null) &&
    a.date === b.date &&
    (a.note ?? '') === (b.note ?? '') &&
    a.forFamily === (!!b.forFamily && b.kind === 'expense')
  )
}

function toInput(t: Transaction): TransactionInput {
  return {
    id: t.id,
    kind: t.kind,
    amount: t.amount,
    accountId: t.accountId,
    transferAccountId: t.transferAccountId ?? undefined,
    categoryId: t.categoryId ?? undefined,
    date: t.date,
    note: t.note ?? undefined,
    forFamily: t.forFamily,
  }
}

export function transactionRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  app.get('/', (c) => {
    const month = c.req.query('month')
    const num = (k: string) => (c.req.query(k) ? Number(c.req.query(k)) : undefined)
    return c.json(
      listTransactions(db, c.get('user').id, {
        month: month && /^\d{4}-\d{2}$/.test(month) ? month : undefined,
        accountId: num('accountId'),
        categoryId: num('categoryId'),
        q: c.req.query('q')?.slice(0, 100),
      }),
    )
  })

  app.post('/', async (c) => {
    const me = c.get('user').id
    const parsed = transactionInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const t = parsed.data

    const existing = rawTransaction(db, t.id)
    if (existing) {
      if (existing.createdBy === me && sameContent(existing, t)) return c.json(existing, 200)
      return c.json({ error: 'conflict' }, 409)
    }

    const problem = check(db, me, t)
    if (problem) return c.json({ error: problem.error }, problem.status)

    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO transactions (id, account_id, created_by, kind, amount, category_id, date, note,
         transfer_account_id, for_family, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      t.id,
      t.accountId,
      me,
      t.kind,
      t.amount,
      t.categoryId ?? null,
      t.date,
      t.note || null,
      t.kind === 'transfer' ? t.transferAccountId! : null,
      t.forFamily && t.kind === 'expense' ? 1 : 0,
      now,
      now,
    )
    return c.json(rawTransaction(db, t.id), 201)
  })

  app.patch('/:id', async (c) => {
    const me = c.get('user').id
    const current = editable(db, c.get('user'), c.req.param('id'))
    if (!current) return c.json({ error: 'not_found' }, 404)
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object') return c.json({ error: 'invalid' }, 400)

    const parsed = transactionInput.safeParse({ ...toInput(current), ...body, id: current.id })
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const t = parsed.data
    const problem = check(db, me, t, current.createdBy)
    if (problem) return c.json({ error: problem.error }, problem.status)

    db.prepare(
      `UPDATE transactions SET account_id = ?, kind = ?, amount = ?, category_id = ?, date = ?, note = ?,
         transfer_account_id = ?, for_family = ?, updated_at = ? WHERE id = ?`,
    ).run(
      t.accountId,
      t.kind,
      t.amount,
      t.categoryId ?? null,
      t.date,
      t.note || null,
      t.kind === 'transfer' ? t.transferAccountId! : null,
      t.forFamily && t.kind === 'expense' ? 1 : 0,
      new Date().toISOString(),
      t.id,
    )
    return c.json(rawTransaction(db, t.id))
  })

  app.delete('/:id', (c) => {
    const current = editable(db, c.get('user'), c.req.param('id'))
    if (!current) return c.json({ error: 'not_found' }, 404)
    tx(db, () => {
      // se saldava un debito, la cifra torna da pagare
      db.prepare(
        `UPDATE asset_values SET value = value + d.amount FROM debt_payments d
         WHERE d.transaction_id = ? AND asset_values.asset_id = d.asset_id AND asset_values.date >= d.value_date`,
      ).run(current.id)
      db.prepare('DELETE FROM transactions WHERE id = ?').run(current.id)
    })
    return c.json({ ok: true })
  })

  return app
}
