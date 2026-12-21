import type { DB } from '../db/index.ts'
import type { User } from '../auth/sessions.ts'
import { accountBalance, ownsPersonalAccount } from '../accounts/queries.ts'
import { insertTransaction } from '../transactions/queries.ts'

export type Scope = 'family' | 'personal'
export type GoalRow = {
  id: number
  name: string
  target: number
  dueDate: string | null
  accountId: number
  scope: Scope
  createdBy: number
}

const goalColumns = `id, name, target, due_date AS dueDate, account_id AS accountId, scope, created_by AS createdBy`

export function findGoal(db: DB, id: number) {
  return db.prepare(`SELECT ${goalColumns} FROM goals WHERE id = ? AND archived = 0`).get(id) as GoalRow | undefined
}

// gli obiettivi personali li vede solo chi li ha creati, quelli di famiglia tutti
export function visible(goal: GoalRow | undefined, user: User): goal is GoalRow {
  return !!goal && (goal.scope === 'family' || goal.createdBy === user.id)
}

export function canManage(goal: GoalRow, user: User) {
  return goal.createdBy === user.id || (goal.scope === 'family' && user.role === 'admin')
}

export function listGoals(db: DB, userId: number, scope: Scope = 'family') {
  const goals = db
    .prepare(
      `SELECT ${goalColumns} FROM goals
       WHERE archived = 0 AND scope = :scope AND (scope = 'family' OR created_by = :userId) ORDER BY id`,
    )
    .all({ scope, userId }) as GoalRow[]
  const contributions = db.prepare(
    `SELECT t.amount, t.date, u.id AS userId, u.name, u.color FROM transactions t
     JOIN users u ON u.id = t.created_by
     WHERE t.kind = 'transfer' AND t.transfer_account_id = ? ORDER BY t.date DESC, t.created_at DESC`,
  )
  return goals.map(({ accountId, ...g }) => ({
    ...g,
    saved: accountBalance(db, accountId),
    contributions:
      g.scope === 'family'
        ? (contributions.all(accountId) as { amount: number; date: string; userId: number; name: string; color: string }[]).map(
            (c) => ({ amount: c.amount, date: c.date, user: { id: c.userId, name: c.name, color: c.color } }),
          )
        : [],
  }))
}

// da chiamare dentro una transazione: crea il conto e l'obiettivo insieme
export function createGoal(
  db: DB,
  userId: number,
  g: { name: string; target: number; dueDate?: string | null; scope: Scope },
): number {
  const now = new Date().toISOString()
  const acc = db
    .prepare(`INSERT INTO accounts (name, kind, scope, created_at) VALUES (?, 'savings', ?, ?)`)
    .run(g.name, g.scope, now)
  if (g.scope === 'personal') {
    db.prepare('INSERT INTO account_owners (account_id, user_id) VALUES (?, ?)').run(acc.lastInsertRowid, userId)
  }
  return Number(
    db
      .prepare('INSERT INTO goals (name, target, due_date, account_id, created_by, created_at, scope) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(g.name, g.target, g.dueDate ?? null, acc.lastInsertRowid, userId, now, g.scope).lastInsertRowid,
  )
}

export function withdrawFromGoal(
  db: DB,
  userId: number,
  goal: GoalRow,
  m: { id?: string; accountId: number; amount: number; date: string },
) {
  if (!ownsPersonalAccount(db, userId, m.accountId)) return { error: 'account_not_found' as const }
  if (m.amount > accountBalance(db, goal.accountId)) return { error: 'insufficient' as const }
  const transaction = insertTransaction(db, userId, {
    id: m.id,
    kind: 'transfer',
    amount: m.amount,
    accountId: goal.accountId,
    transferAccountId: m.accountId,
    date: m.date,
    note: goal.name,
  })
  return { transaction }
}
