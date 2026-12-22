import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { DB } from '../db/index.ts'
import { randomToken, sha256 } from './crypto.ts'

export const COOKIE = 'hm_session'
const DAY = 24 * 60 * 60 * 1000
const TTL = 30 * DAY

export type User = {
  id: number
  name: string
  username: string
  role: 'admin' | 'member'
  locale: 'it' | 'en'
  theme: 'dark' | 'light'
  color: string
}

export const userColumns = 'u.id, u.name, u.username, u.role, u.locale, u.theme, u.color'

export function createSession(db: DB, userId: number, userAgent: string | undefined, now = new Date()) {
  const token = randomToken()
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString())
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    sha256(token),
    userId,
    now.toISOString(),
    new Date(now.getTime() + TTL).toISOString(),
    now.toISOString(),
    userAgent?.slice(0, 200) ?? null,
  )
  return token
}

export function getSession(db: DB, token: string, now = new Date()): { id: number; user: User } | null {
  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.last_seen_at, ${userColumns}
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(sha256(token), now.toISOString()) as (User & { session_id: number; last_seen_at: string }) | undefined
  if (!row) return null

  if (now.getTime() - Date.parse(row.last_seen_at) > DAY) {
    db.prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?').run(
      now.toISOString(),
      new Date(now.getTime() + TTL).toISOString(),
      row.session_id,
    )
  }
  const { session_id: id, last_seen_at: _l, ...user } = row
  return { id, user }
}

export function revokeSession(db: DB, token: string) {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token))
}

export function revokeAllSessions(db: DB, userId: number) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId)
  db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(userId)
}

function isSecure(c: Context) {
  return (
    process.env.NODE_ENV === 'production' ||
    new URL(c.req.url).protocol === 'https:' ||
    c.req.header('x-forwarded-proto') === 'https'
  )
}

export function startSession(c: Context, db: DB, userId: number) {
  const token = createSession(db, userId, c.req.header('user-agent'))
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    sameSite: 'Strict',
    secure: isSecure(c),
    path: '/',
    maxAge: TTL / 1000,
  })
}

export function endSession(c: Context, db: DB) {
  const token = getCookie(c, COOKIE)
  if (token) revokeSession(db, token)
  deleteCookie(c, COOKIE, { path: '/' })
}
