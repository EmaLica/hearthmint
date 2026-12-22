import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { hashRecoveryCode, recoveryCode } from '../auth/crypto.ts'
import { RateLimiter } from '../auth/rate-limit.ts'
import { matchingStep } from '../auth/totp.ts'

export type CodeResult = 'ok' | 'backup' | 'missing' | 'wrong' | 'blocked'

export function secretOf(db: DB, userId: number) {
  return (db.prepare('SELECT totp_secret AS secret FROM users WHERE id = ?').get(userId) as { secret: string | null }).secret
}

export function codesLeft(db: DB, userId: number) {
  return (db.prepare('SELECT count(*) AS n FROM backup_codes WHERE user_id = ?').get(userId) as { n: number }).n
}

export function renewCodes(db: DB, userId: number) {
  const codes = Array.from({ length: 8 }, () => recoveryCode(8))
  db.prepare('DELETE FROM backup_codes WHERE user_id = ?').run(userId)
  const add = db.prepare('INSERT INTO backup_codes (user_id, code_hash) VALUES (?, ?)')
  for (const code of codes) add.run(userId, hashRecoveryCode(code))
  return codes
}

export function turnOff(db: DB, userId: number) {
  db.prepare('UPDATE users SET totp_secret = NULL, totp_pending = NULL WHERE id = ?').run(userId)
  db.prepare('DELETE FROM backup_codes WHERE user_id = ?').run(userId)
}

export function turnOn(db: DB, userId: number, secret: string, step: number) {
  return tx(db, () => {
    db.prepare('UPDATE users SET totp_secret = ?, totp_pending = NULL, totp_step = ? WHERE id = ?').run(secret, step, userId)
    return renewCodes(db, userId)
  })
}

// i tentativi si contano per persona e non per indirizzo: sei cifre si indovinano da tanti indirizzi insieme
export function secondFactor(db: DB, limiter = new RateLimiter(5, 15 * 60_000)) {
  return function check(userId: number, code: string | undefined): CodeResult {
    const secret = secretOf(db, userId)
    if (!secret) return 'ok'
    if (!code) return 'missing'
    const key = String(userId)
    if (limiter.blocked(key)) return 'blocked'

    const step = matchingStep(secret, code.replace(/\s/g, ''))
    // un codice già usato non vale una seconda volta
    if (step !== null && db.prepare('UPDATE users SET totp_step = ? WHERE id = ? AND totp_step < ?').run(step, userId, step).changes) {
      limiter.reset(key)
      return 'ok'
    }
    if (db.prepare('DELETE FROM backup_codes WHERE user_id = ? AND code_hash = ?').run(userId, hashRecoveryCode(code)).changes) {
      limiter.reset(key)
      return 'backup'
    }
    limiter.fail(key)
    return 'wrong'
  }
}

export type CheckCode = ReturnType<typeof secondFactor>

export const codeErrors = {
  missing: ['code_required', 401],
  wrong: ['wrong_code', 401],
  blocked: ['too_many_attempts', 429],
} as const
