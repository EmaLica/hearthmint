import { Hono } from 'hono'
import { serveStatic } from '@hono/node-server/serve-static'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DB } from './db/index.ts'
import { sameOrigin } from './auth/middleware.ts'
import { GateFull } from './auth/gate.ts'
import { authRoutes } from './auth/routes.ts'
import { inviteRoutes, memberRoutes } from './auth/invites.ts'
import { setupRoutes } from './setup.ts'
import { categoryRoutes } from './categories/routes.ts'
import { adminRoutes } from './admin/routes.ts'
import { familyRoutes } from './family/routes.ts'
import { deadlineRoutes } from './deadlines/routes.ts'
import { goalRoutes } from './goals/routes.ts'
import { requestRoutes } from './requests/routes.ts'
import { pushRoutes } from './push/routes.ts'
import { createPusher, type Pusher } from './push/service.ts'
import { accountRoutes } from './accounts/routes.ts'
import { transactionRoutes } from './transactions/routes.ts'
import { summaryRoutes } from './summary/routes.ts'
import { paymentRoutes } from './payments/routes.ts'
import { budgetRoutes } from './budgets/routes.ts'
import { wealthRoutes } from './wealth/routes.ts'
import { sharingRoutes } from './wealth/sharing.ts'
import { familyWishRoutes } from './wishes/family.ts'
import { previewRoutes } from './wishes/preview.ts'
import { wishRoutes } from './wishes/routes.ts'
import { reauth } from './security/reauth.ts'
import { securityRoutes } from './security/routes.ts'
import { secondFactor } from './security/second-factor.ts'
import type { Net } from './net/safe-fetch.ts'

export type AppDeps = {
  db: DB
  now?: () => Date
  staticDir?: string
  pusher?: Pusher
  net?: Net
}

// Radix inserisce i suoi <style> a mano, per questo lo stile resta 'unsafe-inline'
const pagePolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

export function createApp({ db, staticDir, net, pusher = createPusher(db, async () => {}) }: AppDeps) {
  const app = new Hono()

  app.onError((err, c) => {
    if (err instanceof GateFull) return c.json({ error: 'busy' }, 503)
    console.error(err)
    return c.json({ error: 'internal' }, 500)
  })

  app.use('*', async (c, next) => {
    await next()
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Referrer-Policy', 'same-origin')
    c.header('X-Frame-Options', 'DENY')
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    c.header('Content-Security-Policy', c.req.path.startsWith('/api/') ? "default-src 'none'; frame-ancestors 'none'" : pagePolicy)
  })

  const checkCode = secondFactor(db)
  const confirm = reauth(db, checkCode)

  app.use('/api/*', sameOrigin)
  app.get('/api/health', (c) => c.json({ ok: true }))
  app.route('/api/setup', setupRoutes(db))
  app.route('/api/auth', authRoutes(db, checkCode))
  app.route('/api/security', securityRoutes(db, confirm))
  app.route('/api/invites', inviteRoutes(db))
  app.route('/api/members', memberRoutes(db))
  app.route('/api/categories', categoryRoutes(db))
  app.route('/api/accounts', accountRoutes(db))
  app.route('/api/transactions', transactionRoutes(db))
  app.route('/api/payments', paymentRoutes(db))
  app.route('/api/budgets', budgetRoutes(db))
  app.route('/api/wealth', wealthRoutes(db))
  app.route('/api/wealth', sharingRoutes(db))
  app.route('/api/wishes/preview', previewRoutes(db, net))
  app.route('/api/wishes', familyWishRoutes(db))
  app.route('/api/wishes', wishRoutes(db, pusher))
  app.route('/api/summary', summaryRoutes(db))
  app.route('/api/admin', adminRoutes(db, confirm, pusher))
  app.route('/api/family', familyRoutes(db))
  app.route('/api/deadlines', deadlineRoutes(db))
  app.route('/api/goals', goalRoutes(db))
  app.route(
    '/api/requests',
    requestRoutes(db, {
      onCreated: (r) =>
        void pusher.notifyUser(r.toUser.id, {
          title: `${r.fromUser.name} ti chiede ${(r.amount / 100).toFixed(2).replace('.', ',')} €`,
          body: r.reason,
          url: '/home/requests',
        }),
      onAnswered: (r) =>
        void pusher.notifyUser(r.fromUser.id, {
          title: `${r.toUser.name} ha ${r.status === 'approved' ? 'approvato' : 'rifiutato'} la tua richiesta`,
          body: r.reason,
          url: '/home/requests',
        }),
    }),
  )
  app.route('/api/push', pushRoutes(db))
  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404))

  if (staticDir) {
    const index = readFileSync(join(staticDir, 'index.html'), 'utf8')
    app.use('/*', serveStatic({ root: staticDir }))
    app.get('*', (c) => c.html(index))
  }

  return app
}
