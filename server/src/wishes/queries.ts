import type { WishOptionInput, WishPriority, WishStatus, WishVisibility } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { accountBalance } from '../accounts/queries.ts'
import { findGoal } from '../goals/queries.ts'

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
  goalId: number | null
  pauseUntil: string | null
  autoCheck: number
  checkErrors: number
}

export type PartRow = { id: number; name: string; chosenId: number | null; purchaseId: string | null }

export type OptionRow = {
  id: number
  partId: number
  title: string
  url: string | null
  shop: string | null
  price: number | null
  targetPrice: number | null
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
  created_at AS createdAt, goal_id AS goalId,
  pause_until AS pauseUntil, auto_check AS autoCheck, check_errors AS checkErrors`

const optionColumns = `o.id, o.part_id AS partId, o.title, o.url, o.shop, o.price, o.target_price AS targetPrice, o.shipping, o.duties,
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
    .prepare('SELECT id, name, chosen_id AS chosenId, purchase_id AS purchaseId FROM wish_parts WHERE wish_id = ? ORDER BY id')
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

// se la spesa è stata corretta nei movimenti vale l'importo corretto
export function wishPurchases(db: DB, wishId: number) {
  return db
    .prepare(
      `SELECT p.id, coalesce(t.amount, p.amount) AS amount, coalesce(t.date, p.date) AS date
       FROM wish_purchases p LEFT JOIN transactions t ON t.id = p.expense_id
       WHERE p.wish_id = ? AND p.undone_at IS NULL ORDER BY p.created_at`,
    )
    .all(wishId) as { id: string; amount: number; date: string }[]
}

export function linkedGoal(db: DB, wish: WishRow) {
  const goal = wish.goalId ? findGoal(db, wish.goalId) : undefined
  return goal?.scope === 'personal' && goal.createdBy === wish.userId ? goal : undefined
}

function describe(db: DB, wish: WishRow) {
  const byPart = db.prepare(`SELECT ${optionColumns} FROM wish_options o WHERE o.part_id = ? ORDER BY o.id`)
  let remaining: number | null = null
  let partial = false

  const parts = wishParts(db, wish.id).map((part) => {
    const options = (byPart.all(part.id) as OptionRow[]).map((row) => {
      const { partId: _, imageAt: __, ...o } = row
      return { ...o, total: optionTotal(row), image: imageUrl(wish.id, row), history: priceHistory(db, row.id) }
    })
    const cost = options.find((o) => o.id === part.chosenId)?.total ?? null
    if (!part.purchaseId) {
      if (cost === null) partial = true
      else remaining = (remaining ?? 0) + cost
    }
    return { ...part, options }
  })

  const chosen = parts.map((p) => p.options.find((o) => o.id === p.chosenId))
  const image = [...chosen, ...parts.flatMap((p) => p.options)].find((o) => o?.image)?.image ?? null
  return { parts, image, partial, remaining: remaining as number | null }
}

// dopo tre tentativi andati male di fila il controllo del prezzo si spegne
export const MAX_CHECK_ERRORS = 3

export function wishView(db: DB, wish: WishRow) {
  const { parts, image, partial, remaining } = describe(db, wish)
  const purchases = wishPurchases(db, wish.id)
  const spent = purchases.reduce((sum, p) => sum + p.amount, 0)
  const goal = linkedGoal(db, wish)
  const saved = goal ? Math.max(0, accountBalance(db, goal.accountId)) : 0
  const { userId, goalId: _, checkErrors, ...rest } = wish
  return {
    ...rest,
    autoCheck: !!wish.autoCheck,
    checkStopped: !wish.autoCheck && checkErrors >= MAX_CHECK_ERRORS,
    ownerId: userId,
    total: remaining === null && !purchases.length ? null : (remaining ?? 0) + spent,
    partial,
    remaining,
    spent,
    missing: remaining === null ? null : Math.max(0, remaining - saved),
    goal: goal ? { id: goal.id, name: goal.name, target: goal.target, saved } : null,
    purchases,
    image,
    parts,
  }
}

// quello che vedono gli altri: niente obiettivo, acquisti, soldi messi da parte o prezzo atteso
export function sharedView(db: DB, wish: WishRow) {
  const { parts, image, partial, remaining } = describe(db, wish)
  const { id, userId, name, note, priority, dueDate, status } = wish
  return {
    id,
    ownerId: userId,
    name,
    note,
    priority,
    dueDate,
    status,
    total: remaining,
    partial,
    image,
    parts: parts.map(({ purchaseId, options, ...p }) => ({
      ...p,
      options: options.map(({ targetPrice: _, ...o }) => o),
      bought: !!purchaseId,
    })),
  }
}

export const isShared = (wish: Pick<WishRow, 'visibility' | 'status'>) =>
  wish.visibility === 'family' && (wish.status === 'active' || wish.status === 'paused')

export function listShared(db: DB) {
  return db
    .prepare(`SELECT ${wishColumns} FROM wishes WHERE visibility = 'family' AND status IN ('active', 'paused') ORDER BY id DESC`)
    .all() as WishRow[]
}

export function listWishes(db: DB, userId: number) {
  const rows = db.prepare(`SELECT ${wishColumns} FROM wishes WHERE user_id = ? ORDER BY id DESC`).all(userId) as WishRow[]
  return rows.map((w) => wishView(db, w))
}

export function listPlan(db: DB, userId: number) {
  const rows = db
    .prepare(
      `SELECT ${wishColumns} FROM wishes WHERE user_id = ? AND status = 'active'
       ORDER BY position IS NULL, position, CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, id`,
    )
    .all(userId) as WishRow[]
  return rows
    .map((w) => wishView(db, w))
    .map(({ id, name, image, missing, partial, dueDate }) => ({ id, name, image, missing, partial, dueDate }))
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
        `INSERT INTO wish_options (part_id, title, url, shop, price, target_price, shipping, duties, other_costs,
           original_amount, original_currency, pros, cons, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        partId,
        o.title,
        o.url ?? null,
        o.shop || null,
        o.price ?? null,
        o.targetPrice ?? null,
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

// dice se con questo aggiornamento il prezzo è sceso alla cifra voluta
export function updateOption(db: DB, current: OptionRow, patch: Partial<WishOptionInput>) {
  const o = { ...current, ...patch }
  db.prepare(
    `UPDATE wish_options SET title = ?, url = ?, shop = ?, price = ?, target_price = ?, shipping = ?, duties = ?, other_costs = ?,
       original_amount = ?, original_currency = ?, pros = ?, cons = ? WHERE id = ?`,
  ).run(
    o.title,
    o.url || null,
    o.shop || null,
    o.price,
    o.targetPrice,
    o.shipping,
    o.duties,
    o.otherCosts,
    o.originalAmount,
    o.originalCurrency,
    o.pros || null,
    o.cons || null,
    current.id,
  )
  if (!o.price || o.price === current.price) return false
  recordPrice(db, current.id, o.price)
  return !!o.targetPrice && o.price <= o.targetPrice && (!current.price || current.price > o.targetPrice)
}

export function touchWish(db: DB, id: number) {
  db.prepare('UPDATE wishes SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), id)
}
