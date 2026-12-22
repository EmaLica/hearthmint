import { addDays, lastMonths, monthAfter } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { listAccounts, myAccountsSql } from '../accounts/queries.ts'

export type Settings = { reserve: number; monthly: number; pauseOver: number | null }

export function wishSettings(db: DB, userId: number): Settings {
  const row = db.prepare('SELECT reserve, monthly, pause_over AS pauseOver FROM wish_settings WHERE user_id = ?').get(userId) as Settings | undefined
  return row ? { ...row } : { reserve: 0, monthly: 0, pauseOver: null }
}

export function saveSettings(db: DB, userId: number, patch: Partial<Settings>) {
  const s = { ...wishSettings(db, userId), ...patch }
  db.prepare(
    `INSERT INTO wish_settings (user_id, reserve, monthly, pause_over) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET reserve = excluded.reserve, monthly = excluded.monthly, pause_over = excluded.pause_over`,
  ).run(userId, s.reserve, s.monthly, s.pauseOver)
  return s
}

const spendable = ['cash', 'checking', 'other']

// i pagamenti "conta subito" sono già usciti dal saldo: hanno un movimento collegato
function pendingPayments(db: DB, userId: number, until: string) {
  const { total } = db
    .prepare(
      `SELECT coalesce(sum(o.amount), 0) AS total
       FROM personal_payment_occurrences o JOIN personal_payments p ON p.id = o.payment_id
       WHERE p.user_id = ? AND p.active = 1 AND o.status = 'pending' AND o.transaction_id IS NULL AND o.due_date <= ?`,
    )
    .get(userId, until) as { total: number }
  return total
}

export function monthlyMargin(db: DB, userId: number, today: string) {
  const months = lastMonths(4, today.slice(0, 7)).slice(0, 3)
  const { first } = db
    .prepare(
      `SELECT min(substr(date, 1, 7)) AS first FROM transactions
       WHERE account_id IN (${myAccountsSql}) OR transfer_account_id IN (${myAccountsSql})`,
    )
    .get({ userId }) as { first: string | null }
  if (!first || first > months[0]!) return null

  // i versamenti al conto di casa sono soldi usciti: senza, la media sarebbe troppo alta
  const house = `(SELECT id FROM accounts WHERE scope = 'family' AND id NOT IN (SELECT account_id FROM goals))`
  const sums = db
    .prepare(
      `SELECT coalesce(sum(CASE WHEN kind = 'income' AND account_id IN (${myAccountsSql}) THEN amount END), 0) AS income,
              coalesce(sum(CASE WHEN kind = 'expense' AND account_id IN (${myAccountsSql}) THEN amount END), 0) AS expense,
              coalesce(sum(CASE WHEN kind = 'transfer' AND account_id IN (${myAccountsSql}) AND transfer_account_id IN ${house} THEN amount
                                WHEN kind = 'transfer' AND transfer_account_id IN (${myAccountsSql}) AND account_id IN ${house} THEN -amount
                           END), 0) AS house
       FROM transactions WHERE substr(date, 1, 7) BETWEEN :from AND :to`,
    )
    .get({ userId, from: months[0]!, to: months[2]! }) as { income: number; expense: number; house: number }
  return { ...sums, average: Math.floor((sums.income - sums.expense - sums.house) / 3) }
}

export function affordability(db: DB, userId: number, missing: number | null, today: string) {
  const balance = listAccounts(db, userId)
    .filter((a) => a.scope === 'personal' && !a.archived && spendable.includes(a.kind))
    .reduce((sum, a) => sum + a.balance, 0)
  const pending = pendingPayments(db, userId, addDays(today, 30))
  const { reserve } = wishSettings(db, userId)
  const available = balance - pending - reserve
  const outcome =
    missing === null ? null : available >= missing ? 'yes' : available + reserve >= missing ? 'reserve' : 'no'

  const margin = monthlyMargin(db, userId, today)
  const month =
    missing && margin && margin.average > 0 ? monthAfter(today, Math.ceil(missing / margin.average)) : null
  const problem = !margin ? 'short_history' : margin.average <= 0 ? 'no_margin' : missing && !month ? 'too_far' : null

  return { balance, pending, reserve, available, missing, outcome, margin, month, problem }
}
