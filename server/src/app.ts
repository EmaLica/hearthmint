import { Hono } from 'hono'
import type { DatabaseSync } from 'node:sqlite'

export type DB = DatabaseSync

export type AppDeps = {
  db: DB
  now?: () => Date
}

export function createApp(deps: AppDeps) {
  const app = new Hono()

  app.get('/api/health', (c) => c.json({ ok: true }))

  return app
}
