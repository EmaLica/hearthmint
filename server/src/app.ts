import { Hono } from 'hono'
import type { DB } from './db/index.ts'


export type AppDeps = {
  db: DB
  now?: () => Date
}

export function createApp(deps: AppDeps) {
  const app = new Hono()

  app.get('/api/health', (c) => c.json({ ok: true }))

  return app
}
