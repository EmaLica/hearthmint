import { Hono } from 'hono'
import { z } from 'zod'
import type { DB } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { vapidKeys } from './service.ts'

const subscription = z.object({
  endpoint: z.url().max(1000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
})

export function pushRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  app.get('/key', (c) => c.json({ key: vapidKeys(db).publicKey }))

  app.post('/subscribe', async (c) => {
    const parsed = subscription.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid' }, 400)
    const { endpoint, keys } = parsed.data
    db.prepare(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    ).run(c.get('user').id, endpoint, keys.p256dh, keys.auth, new Date().toISOString())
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
