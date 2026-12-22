import type { Context } from 'hono'
import { z } from 'zod'
import type { DB } from '../db/index.ts'
import { verifyPassword } from '../auth/crypto.ts'
import type { AppEnv } from '../auth/middleware.ts'
import { RateLimiter } from '../auth/rate-limit.ts'
import { record } from './events.ts'
import { codeErrors, type CheckCode } from './second-factor.ts'

export const proof = { password: z.string().min(1).max(200), code: z.string().max(40).optional() }

// una sessione rubata non basta per cambiare le chiavi di casa
export function reauth(db: DB, checkCode: CheckCode, limiter = new RateLimiter(5, 15 * 60_000)) {
  return async function confirm(c: Context<AppEnv>, given: { password: string; code?: string | undefined }) {
    const me = c.get('user').id
    const key = String(me)
    if (limiter.blocked(key)) return c.json({ error: 'too_many_attempts' }, 429)
    const { hash } = db.prepare('SELECT password_hash AS hash FROM users WHERE id = ?').get(me) as { hash: string }
    if (!(await verifyPassword(given.password, hash))) {
      limiter.fail(key)
      return c.json({ error: 'wrong_password' }, 403)
    }
    limiter.reset(key)
    const result = checkCode(me, given.code)
    if (result === 'wrong') record(db, me, 'code_failed', c)
    if (result === 'backup') record(db, me, 'backup_code_used', c)
    if (result === 'ok' || result === 'backup') return null
    const [error, status] = codeErrors[result]
    return c.json({ error }, status === 401 ? 403 : status)
  }
}

export type Reauth = ReturnType<typeof reauth>
