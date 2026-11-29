import * as webpush from 'web-push'
import type { DB } from '../db/index.ts'

export type PushPayload = { title: string; body: string; url?: string; tag?: string }
type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } }
export type Sender = (sub: Subscription, payload: string) => Promise<unknown>

function setting(db: DB, key: string) {
  return (db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value
}

// le chiavi VAPID si generano una volta e restano nel db
export function vapidKeys(db: DB) {
  let publicKey = setting(db, 'vapid_public')
  let privateKey = setting(db, 'vapid_private')
  if (!publicKey || !privateKey) {
    const keys = webpush.generateVAPIDKeys()
    publicKey = keys.publicKey
    privateKey = keys.privateKey
    const put = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
    put.run('vapid_public', publicKey)
    put.run('vapid_private', privateKey)
  }
  return { publicKey, privateKey }
}

export function createPusher(db: DB, send?: Sender) {
  const sender: Sender =
    send ??
    ((sub, payload) => {
      const { publicKey, privateKey } = vapidKeys(db)
      return webpush.sendNotification(sub, payload, {
        vapidDetails: { subject: process.env.HM_PUSH_SUBJECT ?? 'mailto:hearthmint@localhost', publicKey, privateKey },
        TTL: 60 * 60 * 24,
        timeout: 10_000,
      })
    })

  async function notifyUser(userId: number, payload: PushPayload) {
    const subs = db
      .prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?')
      .all(userId) as { endpoint: string; p256dh: string; auth: string }[]
    await Promise.all(
      subs.map(async (s) => {
        try {
          await sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload))
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode
          if (status === 404 || status === 410) {
            db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(s.endpoint)
          }
        }
      }),
    )
  }

  async function notifyAll(payload: PushPayload) {
    const users = db.prepare('SELECT id FROM users').all() as { id: number }[]
    await Promise.all(users.map((u) => notifyUser(u.id, payload)))
  }

  return { notifyUser, notifyAll }
}

export type Pusher = ReturnType<typeof createPusher>
