import { Hono } from 'hono'
import { z } from 'zod'
import type { DB } from '../db/index.ts'
import { randomToken, sha256 } from './crypto.ts'
import { requireAdmin, requireUser, type AppEnv } from './middleware.ts'
import { startSession } from './sessions.ts'
import { createUser, password, username, UsernameTaken } from '../users.ts'

const WEEK = 7 * 24 * 60 * 60 * 1000

const inviteBody = z.object({
  name: z.string().trim().min(1).max(40),
  role: z.enum(['admin', 'member']).default('member'),
})
const acceptBody = z.object({ username, password })

type InviteRow = { id: number; name: string; role: 'admin' | 'member' }

function findInvite(db: DB, token: string): InviteRow | undefined {
  return db
    .prepare(
      `SELECT id, name, role FROM invites
       WHERE token_hash = ? AND used_at IS NULL AND cancelled_at IS NULL AND expires_at > ?`,
    )
    .get(sha256(token), new Date().toISOString()) as InviteRow | undefined
}

export function createInvite(db: DB, name: string, role: 'admin' | 'member', createdBy: number) {
  const token = randomToken(24)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + WEEK).toISOString()
  db.prepare(
    `INSERT INTO invites (token_hash, name, role, created_by, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(sha256(token), name, role, createdBy, now.toISOString(), expiresAt)
  return { url: `/invite/${token}`, expiresAt }
}

export function inviteRoutes(db: DB) {
  const app = new Hono<AppEnv>()

  app.post('/', requireUser(db), requireAdmin, async (c) => {
    const parsed = inviteBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    return c.json(createInvite(db, parsed.data.name, parsed.data.role, c.get('user').id), 201)
  })

  app.get('/:token', (c) => {
    const invite = findInvite(db, c.req.param('token'))
    if (!invite) return c.json({ error: 'not_found' }, 404)
    const { name: householdName } = db.prepare('SELECT name FROM household WHERE id = 1').get() as {
      name: string
    }
    return c.json({ name: invite.name, householdName })
  })

  app.post('/:token/accept', async (c) => {
    const invite = findInvite(db, c.req.param('token'))
    if (!invite) return c.json({ error: 'not_found' }, 404)
    const parsed = acceptBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)

    const { locale } = db.prepare('SELECT locale FROM household WHERE id = 1').get() as {
      locale: 'it' | 'en'
    }
    try {
      const { user, recoveryCode } = await createUser(db, {
        name: invite.name,
        ...parsed.data,
        role: invite.role,
        locale,
      })
      const used = db
        .prepare('UPDATE invites SET used_at = ?, used_by = ? WHERE id = ? AND used_at IS NULL AND cancelled_at IS NULL')
        .run(new Date().toISOString(), user.id, invite.id)
      if (used.changes === 0) {
        db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
        return c.json({ error: 'not_found' }, 404)
      }
      startSession(c, db, user.id)
      return c.json({ user, recoveryCode }, 201)
    } catch (err) {
      if (err instanceof UsernameTaken) return c.json({ error: 'username_taken' }, 409)
      throw err
    }
  })

  return app
}

export function memberRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.get('/', requireUser(db), (c) =>
    c.json(db.prepare('SELECT id, name, color, role FROM users ORDER BY id').all()),
  )
  return app
}
