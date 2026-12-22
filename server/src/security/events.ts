import type { DB } from '../db/index.ts'

export type EventKind =
  | 'login'
  | 'login_failed'
  | 'code_failed'
  | 'backup_code_used'
  | 'password_changed'
  | 'recovered'
  | 'totp_on'
  | 'totp_off'
  | 'codes_renewed'
  | 'sessions_ended'
  | 'reset_link'
  | 'reset_cancelled'
  | 'password_reset'

type Req = { req: { header: (k: string) => string | undefined } }

const KEEP = 500
const KEEP_DAYS = 180

// dietro Funnel il socket è sempre 127.0.0.1, l'indirizzo vero arriva da X-Forwarded-For
export function clientIp(c: Req) {
  return c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() || 'local'
}

// senza richiesta è un'azione fatta da altri: niente indirizzo, e va mostrata
export function record(db: DB, userId: number, kind: EventKind, c?: Req, now = new Date()) {
  db.prepare('INSERT INTO security_events (user_id, kind, created_at, ip, user_agent, to_read) VALUES (?, ?, ?, ?, ?, ?)').run(
    userId,
    kind,
    now.toISOString(),
    c ? clientIp(c).slice(0, 64) : null,
    c?.req.header('user-agent')?.slice(0, 200) ?? null,
    kind === 'reset_link' || kind === 'password_reset' ? 1 : 0,
  )
  db.prepare(
    `DELETE FROM security_events WHERE user_id = ? AND (created_at < ? OR id <= (
       SELECT id FROM security_events WHERE user_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?))`,
  ).run(userId, new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString(), userId, KEEP)
}
