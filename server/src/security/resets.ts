import type { DB } from '../db/index.ts'
import { randomToken, sha256 } from '../auth/crypto.ts'

const DAY = 24 * 60 * 60 * 1000

export function createReset(db: DB, userId: number, now = new Date()) {
  const token = randomToken(24)
  const expiresAt = new Date(now.getTime() + DAY).toISOString()
  db.prepare('INSERT OR REPLACE INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(userId, sha256(token), expiresAt)
  return { url: `/reset/${token}`, expiresAt }
}

export function findReset(db: DB, token: string) {
  return db
    .prepare(
      `SELECT u.id, u.name, u.username FROM password_resets r JOIN users u ON u.id = r.user_id
       WHERE r.token_hash = ? AND r.expires_at > ?`,
    )
    .get(sha256(token), new Date().toISOString()) as { id: number; name: string; username: string } | undefined
}

export function cancelReset(db: DB, userId: number) {
  return db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(userId).changes > 0
}
