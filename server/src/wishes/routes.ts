import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import {
  todayLocal,
  wishInput,
  wishOptionInput,
  wishPartInput,
  wishPartPatch,
  wishPatch,
  wishPlanInput,
  wishPurchaseInput,
  wishSettingsInput,
} from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import type { Pusher } from '../push/service.ts'
import { createGoal, findGoal } from '../goals/queries.ts'
import { affordability, saveSettings, wishSettings } from './afford.ts'
import { imageType, MAX_STORED_IMAGE, readImage, saveImage } from './images.ts'
import { buyWish, findPurchase, undoPurchase } from './purchase.ts'
import { notifyPrice } from './reminders.ts'
import { closeReservation, notifyPartBought, notifyReservation, type CloseReason } from './reservations.ts'
import {
  addOption,
  addPart,
  findOption,
  findOwnWish,
  findWish,
  isShared,
  linkedGoal,
  listPlan,
  listWishes,
  touchWish,
  updateOption,
  wishParts,
  wishView,
} from './queries.ts'

const goalLink = z.object({ goalId: z.number().int().positive().optional() })

export function wishRoutes(db: DB, pusher: Pusher) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))

  const view = (id: number, userId: number) => wishView(db, findOwnWish(db, userId, id)!)

  app.get('/', (c) => c.json(listWishes(db, c.get('user').id)))

  app.post('/', async (c) => {
    const me = c.get('user').id
    const parsed = wishInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const w = parsed.data
    const now = new Date().toISOString()
    const id = tx(db, () => {
      const wishId = Number(
        db
          .prepare(
            `INSERT INTO wishes (user_id, name, note, priority, due_date, visibility, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(me, w.name, w.note || null, w.priority ?? 'medium', w.dueDate ?? null, w.visibility ?? 'private', now, now)
          .lastInsertRowid,
      )
      const partId = addPart(db, wishId)
      if (w.option) addOption(db, partId, { ...w.option, title: w.option.title ?? w.name })
      return wishId
    })
    return c.json(view(id, me), 201)
  })

  app.get('/plan', (c) => {
    const me = c.get('user').id
    return c.json({ monthly: wishSettings(db, me).monthly, items: listPlan(db, me) })
  })

  app.put('/plan', async (c) => {
    const me = c.get('user').id
    const parsed = wishPlanInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { monthly, order } = parsed.data
    tx(db, () => {
      saveSettings(db, me, { monthly })
      const move = db.prepare('UPDATE wishes SET position = ? WHERE id = ? AND user_id = ?')
      order.forEach((id, i) => move.run(i, id, me))
    })
    return c.json({ monthly, items: listPlan(db, me) })
  })

  app.get('/settings', (c) => c.json(wishSettings(db, c.get('user').id)))

  app.put('/settings', async (c) => {
    const parsed = wishSettingsInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    return c.json(saveSettings(db, c.get('user').id, parsed.data))
  })

  app.get('/:id{[0-9]+}', (c) => {
    const wish = findOwnWish(db, c.get('user').id, Number(c.req.param('id')))
    return wish ? c.json(wishView(db, wish)) : c.json({ error: 'not_found' }, 404)
  })

  app.patch('/:id{[0-9]+}', async (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    if (!wish) return c.json({ error: 'not_found' }, 404)
    const parsed = wishPatch.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { autoCheck = !!wish.autoCheck, pauseUntil: until, ...fields } = parsed.data
    const w = { ...wish, ...fields }
    // una pausa nuova parte senza scadenza, una già in corso tiene la sua
    const kept = wish.status === 'paused' ? wish.pauseUntil : null
    const pauseUntil = w.status === 'paused' ? (until === undefined ? kept : until) : null
    const checkErrors = autoCheck && !wish.autoCheck ? 0 : wish.checkErrors
    if (wish.status === 'bought' && w.status !== 'bought' && wishParts(db, wish.id).every((p) => p.purchaseId)) {
      return c.json({ error: 'purchased' }, 409)
    }
    const reason: CloseReason = w.visibility === 'private' ? 'private' : w.status === 'bought' ? 'bought' : 'dropped'
    const reservation = tx(db, () => {
      db.prepare(
        `UPDATE wishes SET name = ?, note = ?, priority = ?, due_date = ?, visibility = ?, status = ?,
           pause_until = ?, auto_check = ?, check_errors = ?, updated_at = ? WHERE id = ?`,
      ).run(
        w.name,
        w.note || null,
        w.priority,
        w.dueDate,
        w.visibility,
        w.status,
        pauseUntil,
        autoCheck ? 1 : 0,
        checkErrors,
        new Date().toISOString(),
        wish.id,
      )
      return isShared(w) ? undefined : closeReservation(db, wish, reason)
    })
    notifyReservation(db, pusher, reservation)
    return c.json(view(wish.id, me))
  })

  app.delete('/:id{[0-9]+}', (c) => {
    const wish = findOwnWish(db, c.get('user').id, Number(c.req.param('id')))
    if (!wish) return c.json({ error: 'not_found' }, 404)
    const reservation = tx(db, () => {
      const closed = closeReservation(db, wish, 'deleted')
      db.prepare('DELETE FROM wishes WHERE id = ?').run(wish.id)
      return closed
    })
    notifyReservation(db, pusher, reservation)
    return c.json({ ok: true })
  })

  app.post('/:id{[0-9]+}/parts', async (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    if (!wish) return c.json({ error: 'not_found' }, 404)
    const parsed = wishPartInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    addPart(db, wish.id, parsed.data.name)
    touchWish(db, wish.id)
    return c.json(view(wish.id, me), 201)
  })

  app.patch('/:id{[0-9]+}/parts/:partId{[0-9]+}', async (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    const part = wish && wishParts(db, wish.id).find((p) => p.id === Number(c.req.param('partId')))
    if (!wish || !part) return c.json({ error: 'not_found' }, 404)
    const parsed = wishPartPatch.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const { name, chosenId } = { ...part, ...parsed.data }
    if (chosenId && findOption(db, wish.id, chosenId)?.partId !== part.id) return c.json({ error: 'not_found' }, 404)
    db.prepare('UPDATE wish_parts SET name = ?, chosen_id = ? WHERE id = ?').run(name, chosenId, part.id)
    touchWish(db, wish.id)
    return c.json(view(wish.id, me))
  })

  app.delete('/:id{[0-9]+}/parts/:partId{[0-9]+}', (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    const parts = wish ? wishParts(db, wish.id) : []
    const part = parts.find((p) => p.id === Number(c.req.param('partId')))
    if (!wish || !part) return c.json({ error: 'not_found' }, 404)
    if (parts.length === 1) return c.json({ error: 'last_part' }, 409)
    if (part.purchaseId) return c.json({ error: 'purchased' }, 409)
    db.prepare('DELETE FROM wish_parts WHERE id = ?').run(part.id)
    touchWish(db, wish.id)
    return c.json(view(wish.id, me))
  })

  app.post('/:id{[0-9]+}/parts/:partId{[0-9]+}/options', async (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    const part = wish && wishParts(db, wish.id).find((p) => p.id === Number(c.req.param('partId')))
    if (!wish || !part) return c.json({ error: 'not_found' }, 404)
    const parsed = wishOptionInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const optionId = tx(db, () => addOption(db, part.id, parsed.data))
    touchWish(db, wish.id)
    return c.json({ optionId, wish: view(wish.id, me) }, 201)
  })

  app.patch('/:id{[0-9]+}/options/:optionId{[0-9]+}', async (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    const option = wish && findOption(db, wish.id, Number(c.req.param('optionId')))
    if (!wish || !option) return c.json({ error: 'not_found' }, 404)
    const parsed = wishOptionInput.partial().safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const reached = tx(db, () => updateOption(db, option, parsed.data))
    if (reached) notifyPrice(db, pusher, wish, option.id)
    touchWish(db, wish.id)
    return c.json(view(wish.id, me))
  })

  app.delete('/:id{[0-9]+}/options/:optionId{[0-9]+}', (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    const option = wish && findOption(db, wish.id, Number(c.req.param('optionId')))
    if (!wish || !option) return c.json({ error: 'not_found' }, 404)
    db.prepare('DELETE FROM wish_options WHERE id = ?').run(option.id)
    touchWish(db, wish.id)
    return c.json(view(wish.id, me))
  })

  app.get('/:id{[0-9]+}/options/:optionId{[0-9]+}/image', (c) => {
    const wish = findWish(db, Number(c.req.param('id')))
    const allowed = wish && (wish.userId === c.get('user').id || isShared(wish))
    const option = allowed && findOption(db, wish.id, Number(c.req.param('optionId')))
    const image = option && readImage(db, option.id)
    if (!image) return c.json({ error: 'not_found' }, 404)
    // no-cache: il browser richiede ogni volta, così un desiderio tornato privato non resta in giro
    const etag = `"${Date.parse(image.updatedAt)}"`
    const headers = { etag, 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff' }
    if (c.req.header('if-none-match') === etag) return c.body(null, 304, headers)
    return c.body(image.data, 200, { ...headers, 'content-type': image.mime, 'content-security-policy': "default-src 'none'" })
  })

  app.put(
    '/:id{[0-9]+}/options/:optionId{[0-9]+}/image',
    bodyLimit({ maxSize: MAX_STORED_IMAGE, onError: (c) => c.json({ error: 'too_large' }, 413) }),
    async (c) => {
      const me = c.get('user').id
      const wish = findOwnWish(db, me, Number(c.req.param('id')))
      const option = wish && findOption(db, wish.id, Number(c.req.param('optionId')))
      if (!wish || !option) return c.json({ error: 'not_found' }, 404)
      const data = new Uint8Array(await c.req.arrayBuffer())
      const mime = imageType(data)
      if (!mime) return c.json({ error: 'bad_image' }, 415)
      saveImage(db, option.id, mime, data)
      return c.json(view(wish.id, me))
    },
  )

  app.delete('/:id{[0-9]+}/options/:optionId{[0-9]+}/image', (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    const option = wish && findOption(db, wish.id, Number(c.req.param('optionId')))
    if (!wish || !option) return c.json({ error: 'not_found' }, 404)
    db.prepare('DELETE FROM wish_images WHERE option_id = ?').run(option.id)
    return c.json(view(wish.id, me))
  })

  app.get('/:id{[0-9]+}/afford', (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    if (!wish) return c.json({ error: 'not_found' }, 404)
    return c.json(affordability(db, me, wishView(db, wish).missing, todayLocal()))
  })

  // con goalId collega un obiettivo personale che c'è già, senza ne crea uno con lo stesso importo
  app.post('/:id{[0-9]+}/goal', async (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    if (!wish) return c.json({ error: 'not_found' }, 404)
    const parsed = goalLink.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    if (wish.status !== 'active' && wish.status !== 'paused') return c.json({ error: 'not_open' }, 409)
    if (linkedGoal(db, wish)) return c.json({ error: 'has_goal' }, 409)

    const { goalId } = parsed.data
    if (goalId) {
      const goal = findGoal(db, goalId)
      if (!goal || goal.scope !== 'personal' || goal.createdBy !== me) return c.json({ error: 'goal_not_found' }, 404)
      if (db.prepare(`SELECT 1 FROM wishes WHERE goal_id = ? AND id != ? AND status IN ('active', 'paused')`).get(goalId, wish.id)) {
        return c.json({ error: 'goal_taken' }, 409)
      }
    }
    const { remaining } = wishView(db, wish)
    if (!goalId && !remaining) return c.json({ error: 'no_total' }, 409)
    tx(db, () => {
      const id = goalId ?? createGoal(db, me, { name: wish.name.slice(0, 60), target: remaining!, dueDate: wish.dueDate, scope: 'personal' })
      db.prepare('UPDATE wishes SET goal_id = NULL WHERE goal_id = ?').run(id)
      db.prepare('UPDATE wishes SET goal_id = ? WHERE id = ?').run(id, wish.id)
    })
    return c.json(view(wish.id, me), 201)
  })

  app.delete('/:id{[0-9]+}/goal', (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    if (!wish) return c.json({ error: 'not_found' }, 404)
    db.prepare('UPDATE wishes SET goal_id = NULL WHERE id = ?').run(wish.id)
    return c.json(view(wish.id, me))
  })

  app.post('/:id{[0-9]+}/purchase', async (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    if (!wish) return c.json({ error: 'not_found' }, 404)
    const parsed = wishPurchaseInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid', issues: parsed.error.issues }, 400)
    const res = buyWish(db, wish, parsed.data)
    if ('error' in res) return c.json({ error: res.error }, res.status)
    if (res.closed) notifyReservation(db, pusher, res.reservation)
    else if (res.created) notifyPartBought(db, pusher, wish)
    return c.json(view(wish.id, me), res.created ? 201 : 200)
  })

  app.post('/:id{[0-9]+}/purchases/:purchaseId/undo', (c) => {
    const me = c.get('user').id
    const wish = findOwnWish(db, me, Number(c.req.param('id')))
    const purchase = wish && findPurchase(db, me, wish.id, c.req.param('purchaseId'))
    if (!wish || !purchase) return c.json({ error: 'not_found' }, 404)
    undoPurchase(db, wish, purchase)
    return c.json(view(wish.id, me))
  })

  return app
}
