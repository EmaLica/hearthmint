import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { family, firstCategory } from './helpers.ts'

type Budgets = {
  month: string
  items: { categoryId: number; name: string; amount: number; spent: number }[]
  otherSpent: number
}

async function setup() {
  const ctx = await family()
  const acc = (await (await ctx.asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 100000 })).json()) as { id: number }
  const spesa = await firstCategory(ctx.asEma, 'Spesa')
  return { ...ctx, acc, spesa }
}

const spend = (as: Awaited<ReturnType<typeof setup>>['asEma'], accountId: number, categoryId: number | undefined, amount: number, date: string) =>
  as.post('/api/transactions', { id: randomUUID(), kind: 'expense', amount, accountId, categoryId, date })

describe('budgets', () => {
  it('sets, updates and removes a monthly budget', async () => {
    const { asEma, spesa } = await setup()
    expect((await asEma.put(`/api/budgets/${spesa}`, { amount: 30000 })).status).toBe(200)
    expect((await asEma.put(`/api/budgets/${spesa}`, { amount: 35000 })).status).toBe(200)
    let b = (await (await asEma.get('/api/budgets?month=2026-11')).json()) as Budgets
    expect(b.items).toHaveLength(1)
    expect(b.items[0]).toMatchObject({ name: 'Spesa', amount: 35000, spent: 0 })

    expect((await asEma.del(`/api/budgets/${spesa}`)).status).toBe(200)
    b = (await (await asEma.get('/api/budgets?month=2026-11')).json()) as Budgets
    expect(b.items).toHaveLength(0)
    expect((await asEma.del(`/api/budgets/${spesa}`)).status).toBe(404)
  })

  it('counts only my expenses of the month, the rest goes to otherSpent', async () => {
    const { asEma, acc, spesa } = await setup()
    const cats = (await (await asEma.get('/api/categories')).json()) as { id: number; name: string }[]
    const altra = cats.find((c) => c.name !== 'Spesa' && c.id !== spesa)!.id
    await asEma.put(`/api/budgets/${spesa}`, { amount: 30000 })
    await spend(asEma, acc.id, spesa, 4500, '2026-11-03')
    await spend(asEma, acc.id, spesa, 1500, '2026-11-20')
    await spend(asEma, acc.id, spesa, 9900, '2026-10-30')
    await spend(asEma, acc.id, altra, 2000, '2026-11-10')
    await spend(asEma, acc.id, undefined, 700, '2026-11-11')

    const b = (await (await asEma.get('/api/budgets?month=2026-11')).json()) as Budgets
    expect(b.items[0]!.spent).toBe(6000)
    expect(b.otherSpent).toBe(2700)
  })

  it('keeps budgets private and rejects foreign or income categories', async () => {
    const { asEma, asLuca, spesa } = await setup()
    await asEma.put(`/api/budgets/${spesa}`, { amount: 30000 })
    expect(((await (await asLuca.get('/api/budgets?month=2026-11')).json()) as Budgets).items).toHaveLength(0)
    expect((await asLuca.put(`/api/budgets/${spesa}`, { amount: 100 })).status).toBe(404)

    const cats = (await (await asEma.get('/api/categories')).json()) as { id: number; kind: string }[]
    const income = cats.find((c) => c.kind === 'income')!.id
    expect((await asEma.put(`/api/budgets/${income}`, { amount: 100 })).status).toBe(404)
    expect((await asEma.put(`/api/budgets/${spesa}`, { amount: 0 })).status).toBe(400)
  })
})
