import { createMiddleware } from 'hono/factory'
import { getCookie } from 'hono/cookie'
import type { DB } from '../db/index.ts'
import { COOKIE, getSession, type User } from './sessions.ts'

export type AppEnv = { Variables: { user: User; sessionId: number } }

export function requireUser(db: DB) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const token = getCookie(c, COOKIE)
    const session = token ? getSession(db, token) : null
    if (!session) return c.json({ error: 'unauthorized' }, 401)
    c.set('user', session.user)
    c.set('sessionId', session.id)
    await next()
  })
}

export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  if (c.get('user').role !== 'admin') return c.json({ error: 'forbidden' }, 403)
  await next()
})

export const sameOrigin = createMiddleware(async (c, next) => {
  const origin = c.req.header('origin')
  if (origin && c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const host = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? new URL(c.req.url).host
    let originHost = ''
    try {
      originHost = new URL(origin).host
    } catch {}
    if (originHost !== host) return c.json({ error: 'bad_origin' }, 403)
  }
  await next()
})
