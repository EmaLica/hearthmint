import { Hono } from 'hono'
import { z } from 'zod'
import type { DB } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { wealthOverview } from './calc.ts'

const modes = ['none', 'total', 'detail'] as const
type Mode = (typeof modes)[number]

const sharingInput = z.object({ mode: z.enum(modes) })

export function sharingRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  const modeOf = (userId: number) =>
    (db.prepare('SELECT share_mode AS mode FROM users WHERE id = ?').get(userId) as { mode: Mode }).mode

  app.get('/sharing', (c) => c.json({ mode: modeOf(c.get('user').id) }))

  app.put('/sharing', async (c) => {
    const parsed = sharingInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    db.prepare('UPDATE users SET share_mode = ? WHERE id = ?').run(parsed.data.mode, c.get('user').id)
    return c.json({ mode: parsed.data.mode })
  })

  // il patrimonio degli altri membri, solo per chi ha scelto di condividerlo
  app.get('/family', (c) => {
    const members = db
      .prepare(`SELECT id, name, color, share_mode AS mode FROM users WHERE id != ? AND share_mode != 'none' ORDER BY id`)
      .all(c.get('user').id) as { id: number; name: string; color: string; mode: Exclude<Mode, 'none'> }[]

    return c.json(
      members.map(({ id, name, color, mode }) => {
        const w = wealthOverview(db, id)
        const base = { user: { id, name, color }, mode, total: w.totals.total }
        if (mode === 'total') return base
        return {
          ...base,
          accounts: w.accounts.map(({ name, kind, balance }) => ({ name, kind, balance })),
          goals: w.goals,
          assets: w.assets.map(({ name, kind, debt, value }) => ({ name, kind, debt, value })),
        }
      }),
    )
  })

  return app
}
