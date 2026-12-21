import type { WishOptionInput, WishPriority, WishStatus, WishVisibility } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'

export type WishRow = {
  id: number
  userId: number
  name: string
  note: string | null
  priority: WishPriority
  dueDate: string | null
  visibility: WishVisibility
  status: WishStatus
  createdAt: string
}

export type PartRow = { id: number; name: string; chosenId: number | null }

export type OptionRow = {
  id: number
  partId: number
  title: string
  url: string | null
  shop: string | null
  price: number | null
  shipping: number
  duties: number
  otherCosts: number
  originalAmount: number | null
  originalCurrency: string | null
  pros: string | null
  cons: string | null
  imageAt: string | null
}

const wishColumns = `id, user_id AS userId, name, note, priority, due_date AS dueDate, visibility, status,
  created_at AS createdAt`

const optionColumns = `o.id, o.part_id AS partId, o.title, o.url, o.shop, o.price, o.shipping, o.duties,
  o.other_costs AS otherCosts, o.original_amount AS originalAmount, o.original_currency AS originalCurrency,
  o.pros, o.cons, (SELECT updated_at FROM wish_images WHERE option_id = o.id) AS imageAt`

export function findWish(db: DB, id: number) {
  return db.prepare(`SELECT ${wishColumns} FROM wishes WHERE id = ?`).get(id) as WishRow | undefined
}

export function findOwnWish(db: DB, userId: number, id: number) {
  const wish = findWish(db, id)
  return wish?.userId === userId ? wish : undefined
}

export function wishParts(db: DB, wishId: number) {
  return db
    .prepare('SELECT id, name, chosen_id AS chosenId FROM wish_parts WHERE wish_id = ? ORDER BY id')
    .all(wishId) as PartRow[]
}

export function findOption(db: DB, wishId: number, optionId: number) {
  return db
    .prepare(
      `SELECT ${optionColumns} FROM wish_options o JOIN wish_parts p ON p.id = o.part_id
       WHERE o.id = ? AND p.wish_id = ?`,
    )
    .get(optionId, wishId) as OptionRow | undefined
}

export function priceHistory(db: DB, optionId: number) {
  const points = db
    .prepare('SELECT price, created_at AS date FROM wish_prices WHERE option_id = ? ORDER BY id')
    .all(optionId) as { price: number; date: string }[]
  if (!points.length) return null
  const prices = points.map((p) => p.price)
  return { points, min: Math.min(...prices), max: Math.max(...prices), change: prices.at(-1)! - prices[0]! }
}

export const optionTotal = (o: OptionRow) => (o.price === null ? null : o.price + o.shipping + o.duties + o.otherCosts)

const imageUrl = (wishId: number, o: OptionRow) =>
  o.imageAt ? `/api/wishes/${wishId}/options/${o.id}/image?v=${Date.parse(o.imageAt)}` : null

export function wishView(db: DB, wish: WishRow) {
  const byPart = db.prepare(`SELECT ${optionColumns} FROM wish_options o WHERE o.part_id = ? ORDER BY o.id`)
  let total: number | null = null
  let partial = false

  const parts = wishParts(db, wish.id).map((part) => {
    const options = (byPart.all(part.id) as OptionRow[]).map(({ partId: _, imageAt, ...o }) => ({
      ...o,
      total: optionTotal({ ...o, partId: part.id, imageAt }),
      image: imageUrl(wish.id, { ...o, partId: part.id, imageAt }),
      history: priceHistory(db, o.id),
    }))
    const cost = options.find((o) => o.id === part.chosenId)?.total ?? null
    if (cost === null) partial = true
    else total = (total ?? 0) + cost
    return { ...part, options }
  })

  const chosen = parts.map((p) => p.options.find((o) => o.id === p.chosenId))
  const image = [...chosen, ...parts.flatMap((p) => p.options)].find((o) => o?.image)?.image ?? null
  const { userId, ...rest } = wish
  return { ...rest, ownerId: userId, total: total as number | null, partial, image, parts }
}

export function listWishes(db: DB, userId: number) {
  const rows = db.prepare(`SELECT ${wishColumns} FROM wishes WHERE user_id = ? ORDER BY id DESC`).all(userId) as WishRow[]
  return rows.map((w) => wishView(db, w))
}

export function addPart(db: DB, wishId: number, name = '') {
  return Number(db.prepare('INSERT INTO wish_parts (wish_id, name) VALUES (?, ?)').run(wishId, name).lastInsertRowid)
}

function recordPrice(db: DB, optionId: number, price: number) {
  db.prepare('INSERT INTO wish_prices (option_id, price, created_at) VALUES (?, ?, ?)').run(
    optionId,
    price,
    new Date().toISOString(),
  )
}

export function addOption(db: DB, partId: number, o: WishOptionInput) {
  const id = Number(
    db
      .prepare(
        `INSERT INTO wish_options (part_id, title, url, shop, price, shipping, duties, other_costs,
           original_amount, original_currency, pros, cons, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        partId,
        o.title,
        o.url ?? null,
        o.shop || null,
        o.price ?? null,
        o.shipping ?? 0,
        o.duties ?? 0,
        o.otherCosts ?? 0,
        o.originalAmount ?? null,
        o.originalCurrency ?? null,
        o.pros || null,
        o.cons || null,
        new Date().toISOString(),
      ).lastInsertRowid,
  )
  if (o.price) recordPrice(db, id, o.price)
  db.prepare('UPDATE wish_parts SET chosen_id = ? WHERE id = ? AND chosen_id IS NULL').run(id, partId)
  return id
}

export function updateOption(db: DB, current: OptionRow, patch: Partial<WishOptionInput>) {
  const o = { ...current, ...patch }
  db.prepare(
    `UPDATE wish_options SET title = ?, url = ?, shop = ?, price = ?, shipping = ?, duties = ?, other_costs = ?,
       original_amount = ?, original_currency = ?, pros = ?, cons = ? WHERE id = ?`,
  ).run(
    o.title,
    o.url || null,
    o.shop || null,
    o.price,
    o.shipping,
    o.duties,
    o.otherCosts,
    o.originalAmount,
    o.originalCurrency,
    o.pros || null,
    o.cons || null,
    current.id,
  )
  if (o.price && o.price !== current.price) recordPrice(db, current.id, o.price)
}

export function touchWish(db: DB, id: number) {
  db.prepare('UPDATE wishes SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), id)
}
