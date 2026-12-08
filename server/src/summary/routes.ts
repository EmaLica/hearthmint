import { Hono } from 'hono'
import { lastMonths, todayLocal } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { listTransactions } from '../transactions/queries.ts'
import { myAccountsSql } from '../accounts/queries.ts'
import { assetsAt } from '../wealth/calc.ts'

const myAccounts = myAccountsSql

export function summary(db: DB, userId: number, month: string) {
  const months = lastMonths(12, month)

  const flows = db
    .prepare(
      `SELECT substr(date, 1, 7) AS month,
              sum(CASE WHEN kind = 'income' THEN amount ELSE 0 END) AS income,
              sum(CASE WHEN kind = 'expense' THEN amount ELSE 0 END) AS expense
       FROM transactions
       WHERE account_id IN (${myAccounts}) AND substr(date, 1, 7) BETWEEN :from AND :to
       GROUP BY 1`,
    )
    .all({ userId, from: months[0]!, to: month }) as { month: string; income: number; expense: number }[]
  const byMonth = new Map(flows.map((f) => [f.month, f]))
  const cashflow = months.map((m) => ({
    month: m,
    income: byMonth.get(m)?.income ?? 0,
    expense: byMonth.get(m)?.expense ?? 0,
  }))
  const current = cashflow.at(-1)!

  const byCategory = db
    .prepare(
      `SELECT c.id AS categoryId, c.name, c.color, sum(t.amount) AS amount
       FROM transactions t JOIN categories c ON c.id = t.category_id
       WHERE t.kind = 'expense' AND t.account_id IN (${myAccounts}) AND substr(t.date, 1, 7) = :month
       GROUP BY c.id ORDER BY amount DESC`,
    )
    .all({ userId, month })

  const { opening } = db
    .prepare(`SELECT coalesce(sum(opening_balance), 0) AS opening FROM accounts WHERE id IN (${myAccounts})`)
    .get({ userId }) as { opening: number }

  // variazione del patrimonio per mese: i trasferimenti tra conti propri si annullano
  const deltas = db
    .prepare(
      `SELECT substr(date, 1, 7) AS month, sum(delta) AS delta FROM (
         SELECT date, CASE kind WHEN 'income' THEN amount ELSE -amount END AS delta
         FROM transactions WHERE account_id IN (${myAccounts})
         UNION ALL
         SELECT date, amount FROM transactions
         WHERE kind = 'transfer' AND transfer_account_id IN (${myAccounts})
       ) WHERE substr(date, 1, 7) <= :to GROUP BY 1 ORDER BY 1`,
    )
    .all({ userId, to: month }) as { month: string; delta: number }[]

  let running = opening
  let i = 0
  const series = months.map((m) => {
    while (i < deltas.length && deltas[i]!.month <= m) running += deltas[i++]!.delta
    return { month: m, value: running }
  })

  // le voci manuali valgono quanto l'ultimo valore registrato entro fine mese (per il mese in corso, fino a oggi)
  const today = todayLocal()
  const withAssets = series.map((p) => {
    const cutoff = `${p.month}-31` < today ? `${p.month}-31` : today
    return { month: p.month, value: p.value + assetsAt(db, userId, cutoff) }
  })
  const lastCutoff = `${month}-31` < today ? `${month}-31` : today

  const recent = listTransactions(db, userId, { limit: 8 })

  return {
    month,
    income: current.income,
    expense: current.expense,
    net: current.income - current.expense,
    byCategory,
    cashflow,
    netWorth: {
      current: withAssets.at(-1)!.value,
      series: withAssets,
      parts: { accounts: series.at(-1)!.value, assets: assetsAt(db, userId, lastCutoff) },
    },
    recent,
  }
}

export function summaryRoutes(db: DB) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))
  app.get('/', (c) => {
    const q = c.req.query('month')
    const month = q && /^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? q : todayLocal().slice(0, 7)
    return c.json(summary(db, c.get('user').id, month))
  })
  return app
}
