import type { WishPurchaseInput } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import { accountBalance, ownsPersonalAccount } from '../accounts/queries.ts'
import { withdrawFromGoal } from '../goals/queries.ts'
import { insertTransaction } from '../transactions/queries.ts'
import { closeReservation, type Reservation } from './reservations.ts'
import { linkedGoal, wishParts, type WishRow } from './queries.ts'

type PurchaseRow = {
  id: string
  wishId: number
  amount: number
  accountId: number
  date: string
  expenseId: string | null
  withdrawalId: string | null
  goalId: number | null
  previousStatus: string
  undoneAt: string | null
}

const columns = `p.id, p.wish_id AS wishId, p.amount, p.account_id AS accountId, p.date, p.expense_id AS expenseId,
  p.withdrawal_id AS withdrawalId, p.goal_id AS goalId, p.previous_status AS previousStatus, p.undone_at AS undoneAt`

type Problem = { error: string; status: 404 | 409 }
type Done = { created: boolean; closed: boolean; reservation?: Reservation }

export function buyWish(db: DB, wish: WishRow, input: WishPurchaseInput): Problem | Done {
  const { id, accountId, categoryId, amount, date } = input
  const me = wish.userId
  const previous = db.prepare(`SELECT ${columns} FROM wish_purchases p WHERE p.id = ?`).get(id) as PurchaseRow | undefined
  if (previous) {
    const same =
      previous.wishId === wish.id &&
      previous.amount === amount &&
      previous.accountId === accountId &&
      previous.date === date &&
      !previous.undoneAt
    return same ? { created: false, closed: false } : { error: 'conflict', status: 409 }
  }

  if (wish.status !== 'active' && wish.status !== 'paused') return { error: 'not_open', status: 409 }
  const left = wishParts(db, wish.id).filter((p) => !p.purchaseId)
  const parts = input.partIds ? left.filter((p) => input.partIds!.includes(p.id)) : left
  if (!parts.length || (input.partIds && parts.length !== new Set(input.partIds).size)) {
    return { error: 'part_not_available', status: 409 }
  }
  if (!ownsPersonalAccount(db, me, accountId)) return { error: 'account_not_found', status: 404 }
  if (
    categoryId &&
    !db.prepare(`SELECT 1 FROM categories WHERE id = ? AND user_id = ? AND kind = 'expense'`).get(categoryId, me)
  ) {
    return { error: 'category_not_found', status: 404 }
  }

  const goal = linkedGoal(db, wish)
  const closed = parts.length === left.length
  const now = new Date().toISOString()
  const reservation = tx(db, () => {
    const taken = goal ? Math.min(Math.max(0, accountBalance(db, goal.accountId)), amount) : 0
    let withdrawalId: string | null = null
    if (goal && taken > 0) {
      const res = withdrawFromGoal(db, me, goal, { accountId, amount: taken, date })
      if (res.error) throw new Error(res.error)
      withdrawalId = res.transaction.id
    }
    const expense = insertTransaction(db, me, { kind: 'expense', amount, accountId, categoryId, date, note: wish.name })
    db.prepare(
      `INSERT INTO wish_purchases (id, wish_id, amount, account_id, date, expense_id, withdrawal_id, goal_id, previous_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, wish.id, amount, accountId, date, expense.id, withdrawalId, goal?.id ?? null, wish.status, now)
    const mark = db.prepare('UPDATE wish_parts SET purchase_id = ? WHERE id = ?')
    for (const p of parts) mark.run(id, p.id)
    if (closed) {
      db.prepare(`UPDATE wishes SET status = 'bought', updated_at = ? WHERE id = ?`).run(now, wish.id)
      if (goal && accountBalance(db, goal.accountId) === 0) {
        db.prepare('UPDATE goals SET archived = 1 WHERE id = ?').run(goal.id)
      }
      return closeReservation(db, wish, 'bought')
    }
  })
  return { created: true, closed, reservation }
}

export function findPurchase(db: DB, userId: number, wishId: number, id: string) {
  return db
    .prepare(
      `SELECT ${columns} FROM wish_purchases p JOIN wishes w ON w.id = p.wish_id
       WHERE p.id = ? AND p.wish_id = ? AND w.user_id = ?`,
    )
    .get(id, wishId, userId) as PurchaseRow | undefined
}

export function undoPurchase(db: DB, wish: WishRow, purchase: PurchaseRow) {
  if (purchase.undoneAt) return
  const now = new Date().toISOString()
  tx(db, () => {
    const remove = db.prepare('DELETE FROM transactions WHERE id = ?')
    for (const id of [purchase.expenseId, purchase.withdrawalId]) if (id) remove.run(id)
    db.prepare('UPDATE wish_parts SET purchase_id = NULL WHERE purchase_id = ?').run(purchase.id)
    db.prepare('UPDATE wish_purchases SET undone_at = ? WHERE id = ?').run(now, purchase.id)
    if (wish.status === 'bought') {
      db.prepare('UPDATE wishes SET status = ?, updated_at = ? WHERE id = ?').run(purchase.previousStatus, now, wish.id)
    }
    // i soldi sono tornati nell'obiettivo: deve essere di nuovo visibile
    if (purchase.goalId) db.prepare('UPDATE goals SET archived = 0 WHERE id = ?').run(purchase.goalId)
  })
}
