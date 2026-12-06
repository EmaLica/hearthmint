import type { DB } from '../db/index.ts'

export type AccountRow = {
  id: number
  name: string
  kind: string
  scope: 'personal' | 'family'
  openingBalance: number
  balance: number
  archived: boolean
  owners: number[]
}

const balanceSql = `
  a.opening_balance
  + coalesce((SELECT sum(CASE t.kind WHEN 'income' THEN t.amount ELSE -t.amount END)
              FROM transactions t WHERE t.account_id = a.id), 0)
  + coalesce((SELECT sum(t.amount) FROM transactions t
              WHERE t.transfer_account_id = a.id AND t.kind = 'transfer'), 0)`

// conti personali di cui l'utente è (co)proprietario, archiviati esclusi.
// Ci sono anche i conti degli obiettivi personali: i soldi sono ancora suoi.
export const myAccountsSql = `
  SELECT a.id FROM accounts a JOIN account_owners o ON o.account_id = a.id
  WHERE a.scope = 'personal' AND a.archived = 0 AND o.user_id = :userId`

const accessSql = `(a.scope = 'family' OR EXISTS (
  SELECT 1 FROM account_owners o WHERE o.account_id = a.id AND o.user_id = :userId))`

type Raw = Omit<AccountRow, 'owners' | 'archived'> & { owners: string | null; archived: number }

function shape(r: Raw): AccountRow {
  return {
    ...r,
    archived: !!r.archived,
    owners: r.owners ? r.owners.split(',').map(Number) : [],
  }
}

const selectSql = `
  SELECT a.id, a.name, a.kind, a.scope, a.opening_balance AS openingBalance, a.archived,
         ${balanceSql} AS balance,
         (SELECT group_concat(user_id) FROM account_owners WHERE account_id = a.id) AS owners
  FROM accounts a`

export function listAccounts(db: DB, userId: number): AccountRow[] {
  const rows = db
    .prepare(
      `${selectSql} WHERE ${accessSql} AND a.id NOT IN (SELECT account_id FROM goals)
       ORDER BY a.archived, a.sort, a.id`,
    )
    .all({ userId }) as Raw[]
  return rows.map(shape)
}

export function getAccount(db: DB, userId: number, id: number): AccountRow | undefined {
  const row = db
    .prepare(`${selectSql} WHERE a.id = :id AND ${accessSql} AND a.id NOT IN (SELECT account_id FROM goals)`)
    .get({ id, userId }) as
    | Raw
    | undefined
  return row && shape(row)
}

// i conti degli obiettivi si muovono solo con /api/goals/:id/contribute
export function canAccessAccount(db: DB, userId: number, accountId: number): boolean {
  return !!db
    .prepare(`SELECT 1 FROM accounts a WHERE a.id = :id AND ${accessSql} AND a.id NOT IN (SELECT account_id FROM goals)`)
    .get({ id: accountId, userId })
}

// un conto normale e personale di chi chiede, obiettivi esclusi
export function ownsPersonalAccount(db: DB, userId: number, accountId: number): boolean {
  return !!db
    .prepare(`SELECT 1 FROM accounts a WHERE a.id = :id AND a.id IN (${myAccountsSql}) AND a.id NOT IN (SELECT account_id FROM goals)`)
    .get({ id: accountId, userId })
}

export function accountBalance(db: DB, accountId: number): number {
  const row = db.prepare(`SELECT ${balanceSql} AS balance FROM accounts a WHERE a.id = ?`).get(accountId) as
    | { balance: number }
    | undefined
  return row?.balance ?? 0
}
