import { Hono } from 'hono'
import { categoryInput } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'

const columns = 'id, name, kind, icon, color, sort, archived'

export function categoryRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  const find = (userId: number, id: number) =>
    db.prepare(`SELECT ${columns} FROM categories WHERE id = ? AND user_id = ?`).get(id, userId)

  app.get('/', (c) =>
    c.json(
      db
        .prepare(`SELECT ${columns} FROM categories WHERE user_id = ? ORDER BY kind, sort, id`)
        .all(c.get('user').id),
    ),
  )

  app.post('/', async (c) => {
    const parsed = categoryInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const me = c.get('user').id
    const { name, kind, icon, color } = parsed.data
    const { next } = db
      .prepare('SELECT coalesce(max(sort), -1) + 1 AS next FROM categories WHERE user_id = ?')
      .get(me) as { next: number }
    const { lastInsertRowid } = db
      .prepare('INSERT INTO categories (user_id, name, kind, icon, color, sort) VALUES (?, ?, ?, ?, ?, ?)')
      .run(me, name, kind, icon ?? 'dot', color ?? '#8a8f98', next)
    return c.json(find(me, Number(lastInsertRowid)), 201)
  })

  app.patch('/:id', async (c) => {
    const me = c.get('user').id
    const id = Number(c.req.param('id'))
    if (!find(me, id)) return c.json({ error: 'not_found' }, 404)
    const parsed = categoryInput.partial().safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { name, icon, color } = parsed.data
    db.prepare(
      `UPDATE categories SET name = coalesce(?, name), icon = coalesce(?, icon), color = coalesce(?, color)
       WHERE id = ?`,
    ).run(name ?? null, icon ?? null, color ?? null, id)
    return c.json(find(me, id))
  })

  return app
}
