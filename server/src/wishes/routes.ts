import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { wishInput, wishOptionInput, wishPartInput, wishPartPatch, wishPatch } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { imageType, MAX_STORED_IMAGE, readImage, saveImage } from './images.ts'
import { addOption, addPart, findOption, findOwnWish, listWishes, touchWish, updateOption, wishParts, wishView } from './queries.ts'

export function wishRoutes(db: DB) {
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
    const w = { ...wish, ...parsed.data }
    db.prepare(
      `UPDATE wishes SET name = ?, note = ?, priority = ?, due_date = ?, visibility = ?, status = ?, updated_at = ?
       WHERE id = ?`,
    ).run(w.name, w.note || null, w.priority, w.dueDate, w.visibility, w.status, new Date().toISOString(), wish.id)
    return c.json(view(wish.id, me))
  })

  app.delete('/:id{[0-9]+}', (c) => {
    const wish = findOwnWish(db, c.get('user').id, Number(c.req.param('id')))
    if (!wish) return c.json({ error: 'not_found' }, 404)
    db.prepare('DELETE FROM wishes WHERE id = ?').run(wish.id)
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
    tx(db, () => updateOption(db, option, parsed.data))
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
    const wish = findOwnWish(db, c.get('user').id, Number(c.req.param('id')))
    const option = wish && findOption(db, wish.id, Number(c.req.param('optionId')))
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

  return app
}
