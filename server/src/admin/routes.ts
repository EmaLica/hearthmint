import { Hono } from 'hono'
import type { DB } from '../db/index.ts'
import { requireAdmin, requireUser, type AppEnv } from '../auth/middleware.ts'
import { z } from 'zod'
import type { Pusher } from '../push/service.ts'
import { record } from '../security/events.ts'
import { proof, type Reauth } from '../security/reauth.ts'
import { createReset } from '../security/resets.ts'
import { createInvite } from '../auth/invites.ts'

type InviteRow = {
  id: number
  name: string
  role: 'admin' | 'member'
  createdAt: string
  expiresAt: string
  usedAt: string | null
  cancelledAt: string | null
  username: string | null
}

function status(i: InviteRow, now: string) {
  if (i.usedAt) return 'accepted'
  if (i.cancelledAt) return 'cancelled'
  if (i.expiresAt <= now) return 'expired'
  return 'pending'
}

const resetPush = {
  it: { title: 'Link per cambiare la tua password', body: 'Un admin della famiglia ne ha creato uno. Se non lo hai chiesto, annullalo.' },
  en: { title: 'Link to change your password', body: 'A family admin created one. If you did not ask for it, cancel it.' },
}

export function adminRoutes(db: DB, confirm: Reauth, pusher: Pusher) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db), requireAdmin)

  app.get('/members', (c) =>
    c.json(
      db
        .prepare(
          `SELECT u.id, u.name, u.username, u.role, u.color, u.created_at AS createdAt,
                  (SELECT max(last_seen_at) FROM sessions s WHERE s.user_id = u.id) AS lastSeenAt
           FROM users u ORDER BY u.id`,
        )
        .all(),
    ),
  )

  app.post('/members/:id{[0-9]+}/reset', async (c) => {
    const parsed = z.object(proof).safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const member = db.prepare('SELECT id, locale FROM users WHERE id = ?').get(Number(c.req.param('id'))) as
      | { id: number; locale: 'it' | 'en' }
      | undefined
    if (!member) return c.json({ error: 'not_found' }, 404)
    if (member.id === c.get('user').id) return c.json({ error: 'self' }, 409)
    const refused = await confirm(c, parsed.data)
    if (refused) return refused
    const reset = createReset(db, member.id)
    record(db, member.id, 'reset_link')
    void pusher.notifyUser(member.id, { ...(resetPush[member.locale] ?? resetPush.it), url: '/settings/security', tag: 'reset-link' })
    return c.json(reset, 201)
  })

  app.get('/invites', (c) => {
    const now = new Date().toISOString()
    const rows = db
      .prepare(
        `SELECT i.id, i.name, i.role, i.created_at AS createdAt, i.expires_at AS expiresAt,
                i.used_at AS usedAt, i.cancelled_at AS cancelledAt, u.username
         FROM invites i LEFT JOIN users u ON u.id = i.used_by ORDER BY i.id`,
      )
      .all() as InviteRow[]
    return c.json(rows.map((i) => ({ ...i, status: status(i, now) })))
  })

  const find = (id: number) =>
    db.prepare('SELECT id, name, role, used_at AS usedAt FROM invites WHERE id = ?').get(id) as
      | { id: number; name: string; role: 'admin' | 'member'; usedAt: string | null }
      | undefined

  const cancel = (id: number) =>
    db.prepare('UPDATE invites SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL').run(new Date().toISOString(), id)

  app.post('/invites/:id/regenerate', (c) => {
    const invite = find(Number(c.req.param('id')))
    if (!invite) return c.json({ error: 'not_found' }, 404)
    if (invite.usedAt) return c.json({ error: 'already_used' }, 409)
    cancel(invite.id)
    return c.json(createInvite(db, invite.name, invite.role, c.get('user').id), 201)
  })

  app.delete('/invites/:id', (c) => {
    const invite = find(Number(c.req.param('id')))
    if (!invite) return c.json({ error: 'not_found' }, 404)
    if (invite.usedAt) return c.json({ error: 'already_used' }, 409)
    cancel(invite.id)
    return c.json({ ok: true })
  })

  return app
}
