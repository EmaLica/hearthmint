import { Hono } from 'hono'
import { z } from 'zod'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { burnTime, hashPassword, hashRecoveryCode, recoveryCode, verifyPassword } from './crypto.ts'
import { requireUser, type AppEnv } from './middleware.ts'
import { RateLimiter } from './rate-limit.ts'
import { endSession, revokeAllSessions, startSession } from './sessions.ts'
import { getUser, password, username } from '../users.ts'
import { clientIp, record } from '../security/events.ts'
import { cancelReset, findReset } from '../security/resets.ts'
import { codeErrors, turnOff, type CheckCode } from '../security/second-factor.ts'

const code = z.string().max(40).optional()
const loginBody = z.object({ username, password: z.string().min(1).max(200), code })
const recoverBody = z.object({ username, recoveryCode: z.string().min(16).max(40), newPassword: password, code })
const resetBody = z.object({ newPassword: password })

export function authRoutes(
  db: DB,
  checkCode: CheckCode,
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
      if (row) record(db, row.id, 'login_failed', c)
      return c.json({ error: 'invalid_credentials' }, 401)
    }
    const second = checkCode(row.id, parsed.data.code)
    if (second !== 'ok' && second !== 'backup') {
      if (second === 'wrong') record(db, row.id, 'code_failed', c)
      const [error, status] = codeErrors[second]
      return c.json({ error }, status)
    }
    limiter.reset(key)
    if (second === 'backup') record(db, row.id, 'backup_code_used', c)
    record(db, row.id, 'login', c)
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
    // con la verifica attiva il solo foglietto del recupero non basta
    const second = checkCode(row.id, parsed.data.code)
    if (second !== 'ok' && second !== 'backup') {
      if (second === 'wrong') record(db, row.id, 'code_failed', c)
      const [error, status] = codeErrors[second]
      return c.json({ error }, status)
    }
    const next = recoveryCode()
    const hash = await hashPassword(newPassword)
    const { changes } = db
      .prepare('UPDATE users SET password_hash = ?, recovery_hash = ? WHERE id = ? AND recovery_hash = ?')
      .run(hash, hashRecoveryCode(next), row.id, row.recovery_hash)
    if (!changes) return c.json({ error: 'invalid_code' }, 401)
    revokeAllSessions(db, row.id)
    cancelReset(db, row.id)
    limiter.reset(key)
    if (second === 'backup') record(db, row.id, 'backup_code_used', c)
    record(db, row.id, 'recovered', c)
    startSession(c, db, row.id)
    return c.json({ user: getUser(db, row.id), recoveryCode: next })
  })

  app.get('/reset/:token', (c) => {
    const user = findReset(db, c.req.param('token'))
    return user ? c.json({ name: user.name, username: user.username }) : c.json({ error: 'not_found' }, 404)
  })

  app.post('/reset/:token', async (c) => {
    const token = c.req.param('token')
    if (!findReset(db, token)) return c.json({ error: 'not_found' }, 404)
    const parsed = resetBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const hash = await hashPassword(parsed.data.newPassword)
    const user = findReset(db, token)
    if (!user) return c.json({ error: 'not_found' }, 404)
    const next = recoveryCode()
    tx(db, () => {
      db.prepare('UPDATE users SET password_hash = ?, recovery_hash = ? WHERE id = ?').run(hash, hashRecoveryCode(next), user.id)
      turnOff(db, user.id)
      revokeAllSessions(db, user.id)
      cancelReset(db, user.id)
      record(db, user.id, 'password_reset', c)
    })
    startSession(c, db, user.id)
    return c.json({ user: getUser(db, user.id), recoveryCode: next })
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
