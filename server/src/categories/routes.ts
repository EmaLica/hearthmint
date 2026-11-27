import { Hono } from 'hono'
import type { DB } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'

export function categoryRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  app.get('/', (c) =>
    c.json(
      db
        .prepare(
          `SELECT id, name, kind, icon, color, sort, archived FROM categories
           WHERE user_id = ? ORDER BY kind, sort, id`,
        )
        .all(c.get('user').id),
    ),
  )

  return app
}
