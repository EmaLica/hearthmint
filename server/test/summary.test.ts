import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { family } from './helpers.ts'

type Summary = {
  month: string
  income: number
  expense: number
  net: number
  byCategory: { name: string; amount: number }[]
  cashflow: { month: string; income: number; expense: number }[]
  netWorth: { current: number; series: { month: string; value: number }[] }
  recent: unknown[]
}

describe('summary', () => {
  it('excludes archived accounts from current net worth', async () => {
    const { asEma, db } = await family()
    const account = (await (await asEma.post('/api/accounts', {
      name: 'Revolut', kind: 'checking', openingBalance: 1551,
    })).json()) as { id: number }

    // un conto archiviato non conta nel patrimonio
    db.prepare('UPDATE accounts SET archived = 1 WHERE id = ?').run(account.id)

    const s = (await (await asEma.get('/api/summary?month=2026-11')).json()) as Summary
    expect(s.netWorth.current).toBe(0)
  })

  it('splits months by the date string and ignores transfers', async () => {
    const { asEma, asLuca } = await family()
    const acc = (await (await asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 100000 })).json()) as { id: number }
    const cash = (await (await asEma.post('/api/accounts', { name: 'Contanti', kind: 'cash' })).json()) as { id: number }
    const cats = (await (await asEma.get('/api/categories')).json()) as { id: number; name: string }[]
    const spesa = cats.find((c) => c.name === 'Spesa')!.id
    const stipendio = cats.find((c) => c.name === 'Stipendio')!.id
    const post = (t: object) => asEma.post('/api/transactions', { id: randomUUID(), accountId: acc.id, ...t })

    await post({ kind: 'expense', amount: 3000, categoryId: spesa, date: '2026-10-31' })
    await post({ kind: 'expense', amount: 2000, categoryId: spesa, date: '2026-11-01' })
    await post({ kind: 'income', amount: 150000, categoryId: stipendio, date: '2026-11-10' })
    await post({ kind: 'transfer', amount: 10000, transferAccountId: cash.id, date: '2026-11-12' })

    const s = (await (await asEma.get('/api/summary?month=2026-11')).json()) as Summary
    expect(s).toMatchObject({ month: '2026-11', income: 150000, expense: 2000, net: 148000 })
    expect(s.byCategory).toEqual([expect.objectContaining({ name: 'Spesa', amount: 2000 })])
    expect(s.cashflow).toHaveLength(12)
    expect(s.cashflow.at(-2)).toEqual({ month: '2026-10', income: 0, expense: 3000 })
    expect(s.netWorth.current).toBe(100000 - 3000 - 2000 + 150000)
    expect(s.netWorth.series).toHaveLength(12)
    expect(s.netWorth.series.at(-2)).toEqual({ month: '2026-10', value: 97000 })
    expect(s.netWorth.series.at(-3)).toEqual({ month: '2026-09', value: 100000 })
    expect(s.recent).toHaveLength(4)

    const lucas = (await (await asLuca.get('/api/summary?month=2026-11')).json()) as Summary
    expect(lucas).toMatchObject({ income: 0, expense: 0, recent: [] })
    expect(lucas.netWorth.current).toBe(0)
  })
})
