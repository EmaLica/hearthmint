import { Hono } from 'hono'
import { z } from 'zod'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { hashPassword } from '../auth/crypto.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { matchingStep, newSecret, otpauthUri } from '../auth/totp.ts'
import { password } from '../users.ts'
import { record } from './events.ts'
import { proof, type Reauth } from './reauth.ts'
import { cancelReset } from './resets.ts'
import { codesLeft, renewCodes, secretOf, turnOff, turnOn } from './second-factor.ts'

const proofBody = z.object(proof)
const passwordBody = z.object({ ...proof, newPassword: password })
const enableBody = z.object({ code: z.string().max(20) })

export function securityRoutes(db: DB, confirm: Reauth) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  const endOthers = (userId: number, sessionId: number) => {
    db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND session_id IS NULL').run(userId)
    return db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(userId, sessionId).changes
  }

  app.get('/', (c) => {
    const me = c.get('user').id
    const sessions = db
      .prepare(
        `SELECT id, created_at AS createdAt, last_seen_at AS lastSeenAt, user_agent AS userAgent FROM sessions
         WHERE user_id = ? AND expires_at > ? ORDER BY last_seen_at DESC`,
      )
      .all(me, new Date().toISOString()) as { id: number }[]
    return c.json({
      twoFactor: !!secretOf(db, me),
      codesLeft: codesLeft(db, me),
      sessions: sessions.map((s) => ({ ...s, current: s.id === c.get('sessionId') })),
      events: db
        .prepare(
          `SELECT id, kind, created_at AS createdAt, ip, user_agent AS userAgent FROM security_events
           WHERE user_id = ? ORDER BY id DESC LIMIT 100`,
        )
        .all(me),
    })
  })

  app.get('/notices', (c) => {
    const me = c.get('user').id
    const kinds = db
      .prepare('SELECT DISTINCT kind FROM security_events WHERE user_id = ? AND to_read = 1')
      .all(me) as { kind: string }[]
    return c.json(kinds.map((k) => k.kind))
  })

  app.post('/notices/seen', (c) => {
    db.prepare('UPDATE security_events SET to_read = 0 WHERE user_id = ?').run(c.get('user').id)
    return c.json({ ok: true })
  })

  app.delete('/reset-link', (c) => {
    const me = c.get('user').id
    if (cancelReset(db, me)) record(db, me, 'reset_cancelled', c)
    return c.json({ ok: true })
  })

  app.post('/password', async (c) => {
    const parsed = passwordBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const refused = await confirm(c, parsed.data)
    if (refused) return refused
    const me = c.get('user').id
    const hash = await hashPassword(parsed.data.newPassword)
    tx(db, () => {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, me)
      endOthers(me, c.get('sessionId'))
      cancelReset(db, me)
      record(db, me, 'password_changed', c)
    })
    return c.json({ ok: true })
  })

  app.post('/2fa/start', async (c) => {
    const parsed = proofBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const { id, username } = c.get('user')
    if (secretOf(db, id)) return c.json({ error: 'already_on' }, 409)
    const refused = await confirm(c, parsed.data)
    if (refused) return refused
    const secret = newSecret()
    db.prepare('UPDATE users SET totp_pending = ? WHERE id = ?').run(secret, id)
    return c.json({ secret, uri: otpauthUri(secret, username) })
  })

  app.post('/2fa/enable', async (c) => {
    const parsed = enableBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const me = c.get('user').id
    if (secretOf(db, me)) return c.json({ error: 'already_on' }, 409)
    const { pending } = db.prepare('SELECT totp_pending AS pending FROM users WHERE id = ?').get(me) as { pending: string | null }
    if (!pending) return c.json({ error: 'not_started' }, 409)
    const step = matchingStep(pending, parsed.data.code.replace(/\s/g, ''))
    if (step === null) return c.json({ error: 'wrong_code' }, 403)
    const codes = turnOn(db, me, pending, step)
    record(db, me, 'totp_on', c)
    return c.json({ codes })
  })

  app.post('/2fa/disable', async (c) => {
    const parsed = proofBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const refused = await confirm(c, parsed.data)
    if (refused) return refused
    const me = c.get('user').id
    tx(db, () => turnOff(db, me))
    record(db, me, 'totp_off', c)
    return c.json({ ok: true })
  })

  app.post('/2fa/codes', async (c) => {
    const parsed = proofBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const me = c.get('user').id
    if (!secretOf(db, me)) return c.json({ error: 'off' }, 409)
    const refused = await confirm(c, parsed.data)
    if (refused) return refused
    const codes = tx(db, () => renewCodes(db, me))
    record(db, me, 'codes_renewed', c)
    return c.json({ codes })
  })

  app.delete('/sessions/:id{[0-9]+}', (c) => {
    const me = c.get('user').id
    const { changes } = db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(Number(c.req.param('id')), me)
    if (!changes) return c.json({ error: 'not_found' }, 404)
    record(db, me, 'sessions_ended', c)
    return c.json({ ok: true })
  })

  app.delete('/sessions', (c) => {
    const me = c.get('user').id
    if (endOthers(me, c.get('sessionId'))) record(db, me, 'sessions_ended', c)
    return c.json({ ok: true })
  })

  return app
}
