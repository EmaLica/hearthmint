import { Hono } from 'hono'
import { z } from 'zod'
import type { DB } from './db/index.ts'
import { randomToken, sha256 } from './auth/crypto.ts'
import { startSession } from './auth/sessions.ts'
import { createUser, password, username } from './users.ts'
import { timingSafeEqual } from 'node:crypto'

function hasUsers(db: DB) {
  return !!db.prepare('SELECT 1 FROM users LIMIT 1').get()
}

// Genera un nuovo token a ogni avvio finché la famiglia non è configurata.
export function prepareSetup(db: DB): string | null {
  if (hasUsers(db)) return null
  const token = randomToken(9)
  db.prepare(
    `INSERT INTO settings (key, value) VALUES ('setup_token_hash', ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
  ).run(sha256(token))
  return token
}

const setupBody = z.object({
  token: z.string().optional(),
  household: z.object({
    name: z.string().trim().min(1).max(60),
    currency: z.string().regex(/^[A-Z]{3}$/),
    locale: z.enum(['it', 'en']),
  }),
  admin: z.object({ name: z.string().trim().min(1).max(40), username, password }),
})

function tokenMatches(db: DB, token: string | undefined) {
  const row = db.prepare(`SELECT value FROM settings WHERE key = 'setup_token_hash'`).get() as
    | { value: string }
    | undefined
  if (!row || !token) return false
  const a = Buffer.from(row.value)
  const b = Buffer.from(sha256(token))
  return a.length === b.length && timingSafeEqual(a, b)
}

export function setupRoutes(db: DB) {
  const app = new Hono()
  let running = false

  app.get('/status', (c) => c.json({ needsSetup: !hasUsers(db) }))

  app.post('/', async (c) => {
    if (hasUsers(db) || running) return c.json({ error: 'already_set_up' }, 409)
    const raw = (await c.req.json().catch(() => null)) as { token?: unknown } | null
    if (!tokenMatches(db, typeof raw?.token === 'string' ? raw.token : undefined)) {
      return c.json({ error: 'bad_token' }, 403)
    }
    const parsed = setupBody.safeParse(raw)
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { household, admin } = parsed.data

    if (hasUsers(db) || running) return c.json({ error: 'already_set_up' }, 409)
    running = true
    try {
      const { user, recoveryCode } = await createUser(db, { ...admin, role: 'admin', locale: household.locale })
      db.prepare('INSERT INTO household (id, name, currency, locale, created_at) VALUES (1, ?, ?, ?, ?)').run(
        household.name,
        household.currency,
        household.locale,
        new Date().toISOString(),
      )
      db.prepare(`DELETE FROM settings WHERE key = 'setup_token_hash'`).run()
      startSession(c, db, user.id)
      return c.json({ user, recoveryCode }, 201)
    } finally {
      running = false
    }
  })

  return app
}
