import { Hono } from 'hono'
import { accountInput } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { getAccount, listAccounts } from './queries.ts'

const accountPatch = accountInput.partial().omit({ ownerIds: true, scope: true })

export function accountRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  app.get('/', (c) => c.json(listAccounts(db, c.get('user').id)))

  app.get('/:id', (c) => {
    const acc = getAccount(db, c.get('user').id, Number(c.req.param('id')))
    return acc ? c.json(acc) : c.json({ error: 'not_found' }, 404)
  })

  app.post('/', async (c) => {
    const parsed = accountInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const me = c.get('user').id
    const family = parsed.data.scope === 'family'
    const owners = family ? [] : [...new Set([me, ...(parsed.data.ownerIds ?? [])])]

    const known = db
      .prepare(`SELECT count(*) AS n FROM users WHERE id IN (${owners.map(() => '?').join(',') || 'NULL'})`)
      .get(...owners) as { n: number }
    if (!family && known.n !== owners.length) return c.json({ error: 'unknown_owner' }, 400)

    const id = tx(db, () => {
      const { lastInsertRowid } = db
        .prepare(
          `INSERT INTO accounts (name, kind, scope, opening_balance, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(parsed.data.name, parsed.data.kind, parsed.data.scope, parsed.data.openingBalance, new Date().toISOString())
      const addOwner = db.prepare('INSERT INTO account_owners (account_id, user_id) VALUES (?, ?)')
      for (const u of owners) addOwner.run(lastInsertRowid, u)
      return Number(lastInsertRowid)
    })
    return c.json(getAccount(db, me, id), 201)
  })

  app.patch('/:id', async (c) => {
    const me = c.get('user').id
    const id = Number(c.req.param('id'))
    const acc = getAccount(db, me, id)
    if (!acc) return c.json({ error: 'not_found' }, 404)
    if (acc.scope === 'family' && c.get('user').role !== 'admin') return c.json({ error: 'forbidden' }, 403)
    const parsed = accountPatch.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { name, kind, openingBalance } = parsed.data
    db.prepare(
      `UPDATE accounts SET name = coalesce(?, name), kind = coalesce(?, kind),
       opening_balance = coalesce(?, opening_balance) WHERE id = ?`,
    ).run(name ?? null, kind ?? null, openingBalance ?? null, id)
    return c.json(getAccount(db, me, id))
  })

  app.delete('/:id', (c) => {
    const me = c.get('user').id
    const id = Number(c.req.param('id'))
    const acc = getAccount(db, me, id)
    if (!acc) return c.json({ error: 'not_found' }, 404)
    if (acc.scope === 'family' && c.get('user').role !== 'admin') return c.json({ error: 'forbidden' }, 403)
    if (acc.scope === 'personal' && acc.owners.length > 1) {
      db.prepare('DELETE FROM account_owners WHERE account_id = ? AND user_id = ?').run(id, me)
      return c.json({ ok: true, left: true })
    }
    const used = db
      .prepare('SELECT 1 FROM transactions WHERE account_id = ? OR transfer_account_id = ? LIMIT 1')
      .get(id, id)
    if (used) db.prepare('UPDATE accounts SET archived = 1 WHERE id = ?').run(id)
    else db.prepare('DELETE FROM accounts WHERE id = ?').run(id)
    return c.json({ ok: true, archived: !!used })
  })

  return app
}
