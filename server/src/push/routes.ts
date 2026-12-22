import { Hono } from 'hono'
import { z } from 'zod'
import type { DB } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { vapidKeys } from './service.ts'

const pushHosts = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
  ...(process.env.HM_PUSH_HOSTS?.split(',').map((h) => h.trim()).filter(Boolean) ?? []),
]

export function isPushEndpoint(raw: string) {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.port) return false
    return pushHosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))
  } catch {
    return false
  }
}

const subscription = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}={0,2}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{16,30}={0,2}$/),
  }),
})

const MAX_PER_USER = 10

export function pushRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  app.get('/key', (c) => c.json({ key: vapidKeys(db).publicKey }))

  app.post('/subscribe', async (c) => {
    const parsed = subscription.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const { endpoint, keys } = parsed.data
    const me = c.get('user').id
    const existing = db.prepare('SELECT user_id AS userId FROM push_subscriptions WHERE endpoint = ?').get(endpoint) as
      | { userId: number }
      | undefined
    if (existing && existing.userId !== me) return c.json({ error: 'taken' }, 409)
    if (existing) {
      db.prepare('UPDATE push_subscriptions SET p256dh = ?, auth = ?, session_id = ? WHERE endpoint = ?').run(
        keys.p256dh,
        keys.auth,
        c.get('sessionId'),
        endpoint,
      )
      return c.json({ ok: true }, 200)
    }
    const { n } = db.prepare('SELECT count(*) AS n FROM push_subscriptions WHERE user_id = ?').get(me) as { n: number }
    if (n >= MAX_PER_USER) return c.json({ error: 'too_many' }, 429)
    db.prepare('INSERT INTO push_subscriptions (user_id, session_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      me,
      c.get('sessionId'),
      endpoint,
      keys.p256dh,
      keys.auth,
      new Date().toISOString(),
    )
    return c.json({ ok: true }, 201)
  })

  app.delete('/subscribe', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { endpoint?: string } | null
    if (body?.endpoint) {
      db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').run(body.endpoint, c.get('user').id)
    }
    return c.json({ ok: true })
  })

  return app
}
