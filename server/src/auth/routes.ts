import { Hono } from 'hono'
import { z } from 'zod'
import type { DB } from '../db/index.ts'
import { burnTime, hashPassword, hashRecoveryCode, recoveryCode, verifyPassword } from './crypto.ts'
import { requireUser, type AppEnv } from './middleware.ts'
import { RateLimiter } from './rate-limit.ts'
import { endSession, revokeAllSessions, startSession } from './sessions.ts'
import { getUser, password, username } from '../users.ts'

const loginBody = z.object({ username, password: z.string().min(1).max(200) })
const recoverBody = z.object({ username, recoveryCode: z.string().min(16).max(40), newPassword: password })

// dietro Funnel il socket è sempre 127.0.0.1, l'indirizzo vero arriva da X-Forwarded-For
export function clientIp(c: { req: { header: (k: string) => string | undefined } }) {
  return c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() || 'local'
}

export function authRoutes(
  db: DB,
  limiter = new RateLimiter(5, 60_000),
  perIp = new RateLimiter(20, 10 * 60_000),
  perUser = new RateLimiter(30, 10 * 60_000),
) {
  const app = new Hono<AppEnv>()

  app.post('/login', async (c) => {
    const parsed = loginBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid_credentials' }, 401)
    const { username, password } = parsed.data
    const ip = clientIp(c)
    const key = `login:${ip}:${username}`
    if (limiter.blocked(key) || perIp.blocked(ip) || perUser.blocked(username)) {
      return c.json({ error: 'too_many_attempts' }, 429)
    }

    const row = db.prepare('SELECT id, password_hash FROM users WHERE username = ?').get(username) as
      | { id: number; password_hash: string }
      | undefined
    const ok = row ? await verifyPassword(password, row.password_hash) : (await burnTime(password), false)
    if (!row || !ok) {
      limiter.fail(key)
      perIp.fail(ip)
      perUser.fail(username)
      return c.json({ error: 'invalid_credentials' }, 401)
    }
    limiter.reset(key)
    startSession(c, db, row.id)
    return c.json({ user: getUser(db, row.id) })
  })

  app.post('/recover', async (c) => {
    const parsed = recoverBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const { username, recoveryCode: code, newPassword } = parsed.data
    const ip = clientIp(c)
    const key = `recover:${ip}:${username}`
    if (limiter.blocked(key) || perIp.blocked(ip)) return c.json({ error: 'too_many_attempts' }, 429)

    const row = db.prepare('SELECT id, recovery_hash FROM users WHERE username = ?').get(username) as
      | { id: number; recovery_hash: string | null }
      | undefined
    if (!row || row.recovery_hash !== hashRecoveryCode(code)) {
      limiter.fail(key)
      perIp.fail(ip)
      return c.json({ error: 'invalid_code' }, 401)
    }
    const next = recoveryCode()
    db.prepare('UPDATE users SET password_hash = ?, recovery_hash = ? WHERE id = ?').run(
      await hashPassword(newPassword),
      hashRecoveryCode(next),
      row.id,
    )
    revokeAllSessions(db, row.id)
    limiter.reset(key)
    startSession(c, db, row.id)
    return c.json({ user: getUser(db, row.id), recoveryCode: next })
  })

  app.post('/logout', requireUser(db), (c) => {
    endSession(c, db)
    return c.json({ ok: true })
  })

  app.get('/me', requireUser(db), (c) => {
    const household = db.prepare('SELECT name, currency, locale FROM household WHERE id = 1').get()
    return c.json({ user: c.get('user'), household })
  })

  return app
}
