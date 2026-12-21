import { Hono } from 'hono'
import type { DB } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { findWish, isShared, listShared, sharedView, type WishRow } from './queries.ts'
import { openReservation } from './reservations.ts'

export function familyWishRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  // al proprietario la prenotazione non arriva mai, nemmeno come campo vuoto
  const view = (wish: WishRow, viewer: number) => ({
    ...sharedView(db, wish),
    ...(wish.userId === viewer ? {} : { reservedBy: openReservation(db, wish.id) ?? null }),
  })

  const findShared = (id: number) => {
    const wish = findWish(db, id)
    return wish && isShared(wish) ? wish : undefined
  }

  // per il proprietario il proprio desiderio si comporta come uno che non esiste
  const reservable = (id: number, viewer: number) => {
    const wish = findShared(id)
    return wish && wish.userId !== viewer ? wish : undefined
  }

  app.get('/family', (c) => {
    const me = c.get('user').id
    const wishes = listShared(db)
    const users = db.prepare('SELECT id, name, color FROM users ORDER BY id').all() as { id: number; name: string; color: string }[]
    return c.json(
      users
        .map((user) => ({ user, wishes: wishes.filter((w) => w.userId === user.id).map((w) => view(w, me)) }))
        .filter((g) => g.wishes.length),
    )
  })

  app.get('/family/:id{[0-9]+}', (c) => {
    const wish = findShared(Number(c.req.param('id')))
    return wish ? c.json(view(wish, c.get('user').id)) : c.json({ error: 'not_found' }, 404)
  })

  app.post('/:id{[0-9]+}/reserve', (c) => {
    const me = c.get('user').id
    const wish = reservable(Number(c.req.param('id')), me)
    if (!wish) return c.json({ error: 'not_found' }, 404)
    const taker = openReservation(db, wish.id)
    if (taker && taker.id !== me) return c.json({ error: 'taken' }, 409)
    if (!taker) {
      db.prepare('INSERT INTO wish_reservations (wish_id, owner_id, user_id, wish_name, created_at) VALUES (?, ?, ?, ?, ?)').run(
        wish.id,
        wish.userId,
        me,
        wish.name,
        new Date().toISOString(),
      )
    }
    return c.json(view(wish, me), taker ? 200 : 201)
  })

  app.delete('/:id{[0-9]+}/reserve', (c) => {
    const me = c.get('user').id
    const wish = reservable(Number(c.req.param('id')), me)
    if (!wish) return c.json({ error: 'not_found' }, 404)
    db.prepare('DELETE FROM wish_reservations WHERE wish_id = ? AND user_id = ? AND closed_at IS NULL').run(wish.id, me)
    return c.json(view(wish, me))
  })

  app.get('/reservations', (c) => {
    const rows = db
      .prepare(
        `SELECT r.id, CASE WHEN r.closed_at IS NULL THEN r.wish_id END AS wishId,
                CASE WHEN r.closed_at IS NULL THEN w.name ELSE r.wish_name END AS wishName,
                r.closed_reason AS closedReason, o.id AS ownerId, o.name AS ownerName, o.color AS ownerColor
         FROM wish_reservations r JOIN users o ON o.id = r.owner_id LEFT JOIN wishes w ON w.id = r.wish_id
         WHERE r.user_id = ? ORDER BY r.closed_at IS NULL, r.id DESC`,
      )
      .all(c.get('user').id) as {
      id: number
      wishId: number | null
      wishName: string
      closedReason: string | null
      ownerId: number
      ownerName: string
      ownerColor: string
    }[]
    return c.json(
      rows.map(({ ownerId, ownerName, ownerColor, ...r }) => ({ ...r, owner: { id: ownerId, name: ownerName, color: ownerColor } })),
    )
  })

  // solo per far sparire un avviso già letto
  app.delete('/reservations/:id{[0-9]+}', (c) => {
    const { changes } = db
      .prepare('DELETE FROM wish_reservations WHERE id = ? AND user_id = ? AND closed_at IS NOT NULL')
      .run(Number(c.req.param('id')), c.get('user').id)
    return changes ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404)
  })

  return app
}
