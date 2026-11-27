import { Hono } from 'hono'
import type { DB } from './db/index.ts'
import { sameOrigin } from './auth/middleware.ts'
import { authRoutes } from './auth/routes.ts'
import { inviteRoutes, memberRoutes } from './auth/invites.ts'
import { setupRoutes } from './setup.ts'
import { categoryRoutes } from './categories/routes.ts'
import { accountRoutes } from './accounts/routes.ts'
import { transactionRoutes } from './transactions/routes.ts'
import { summaryRoutes } from './summary/routes.ts'

export type AppDeps = {
  db: DB
  now?: () => Date
}

export function createApp({ db }: AppDeps) {
  const app = new Hono()

  app.use('/api/*', sameOrigin)
  app.get('/api/health', (c) => c.json({ ok: true }))
  app.route('/api/setup', setupRoutes(db))
  app.route('/api/auth', authRoutes(db))
  app.route('/api/invites', inviteRoutes(db))
  app.route('/api/members', memberRoutes(db))
  app.route('/api/categories', categoryRoutes(db))
  app.route('/api/accounts', accountRoutes(db))
  app.route('/api/transactions', transactionRoutes(db))
  app.route('/api/summary', summaryRoutes(db))

  return app
}
