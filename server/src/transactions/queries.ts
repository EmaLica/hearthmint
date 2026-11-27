import type { DB } from '../db/index.ts'

export type Transaction = {
  id: string
  kind: 'expense' | 'income' | 'transfer'
  amount: number
  accountId: number
  transferAccountId: number | null
  categoryId: number | null
  date: string
  note: string | null
  forFamily: boolean
  createdBy: number
  createdAt: string
}

export const accessibleAccountsSql = `
  SELECT a.id FROM accounts a
  WHERE a.scope = 'family'
     OR EXISTS (SELECT 1 FROM account_owners o WHERE o.account_id = a.id AND o.user_id = :userId)`

const columns = `
  t.id, t.kind, t.amount, t.account_id AS accountId, t.transfer_account_id AS transferAccountId,
  t.category_id AS categoryId, t.date, t.note, t.for_family AS forFamily, t.created_by AS createdBy,
  t.created_at AS createdAt`

type Raw = Omit<Transaction, 'forFamily'> & { forFamily: number }
const shape = (r: Raw): Transaction => ({ ...r, forFamily: !!r.forFamily })

export function findTransaction(db: DB, userId: number, id: string): Transaction | undefined {
  const row = db
    .prepare(
      `SELECT ${columns} FROM transactions t
       WHERE t.id = :id AND (t.account_id IN (${accessibleAccountsSql})
         OR t.transfer_account_id IN (${accessibleAccountsSql}))`,
    )
    .get({ id, userId }) as Raw | undefined
  return row && shape(row)
}

export function rawTransaction(db: DB, id: string): Transaction | undefined {
  const row = db.prepare(`SELECT ${columns} FROM transactions t WHERE t.id = ?`).get(id) as Raw | undefined
  return row && shape(row)
}

export type ListFilter = { month?: string; accountId?: number; categoryId?: number; q?: string; limit?: number }

export function listTransactions(db: DB, userId: number, f: ListFilter): Transaction[] {
  const where = [
    `(t.account_id IN (${accessibleAccountsSql}) OR t.transfer_account_id IN (${accessibleAccountsSql}))`,
  ]
  const params: Record<string, string | number> = { userId }
  if (f.month) {
    where.push('substr(t.date, 1, 7) = :month')
    params.month = f.month
  }
  if (f.accountId) {
    where.push('(t.account_id = :accountId OR t.transfer_account_id = :accountId)')
    params.accountId = f.accountId
  }
  if (f.categoryId) {
    where.push('t.category_id = :categoryId')
    params.categoryId = f.categoryId
  }
  if (f.q) {
    where.push(`t.note LIKE :q ESCAPE '\\'`)
    params.q = `%${f.q.replace(/[\\%_]/g, (m) => '\\' + m)}%`
  }
  params.limit = f.limit ?? 500
  const rows = db
    .prepare(
      `SELECT ${columns} FROM transactions t WHERE ${where.join(' AND ')}
       ORDER BY t.date DESC, t.created_at DESC LIMIT :limit`,
    )
    .all(params) as Raw[]
  return rows.map(shape)
}
