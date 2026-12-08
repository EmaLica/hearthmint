import { describe, expect, it } from 'vitest'
import { family } from './helpers.ts'

type Asset = { id: number; name: string; kind: string; debt: boolean; value: number; updatedAt: string; history: { date: string; value: number }[] }
type Overview = {
  accounts: { id: number; balance: number }[]
  goals: number
  assets: Asset[]
  totals: { accounts: number; goals: number; assets: number; total: number }
}
type Summary = { netWorth: { current: number; series: { month: string; value: number }[]; parts: { accounts: number; assets: number } } }

describe('wealth', () => {
  it('adds assets and subtracts debts from the total', async () => {
    const { asEma } = await family()
    await asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 200000 })
    expect((await asEma.post('/api/wealth/assets', { name: 'Appartamento', kind: 'property', value: 15000000 })).status).toBe(201)
    await asEma.post('/api/wealth/assets', { name: 'Mutuo', kind: 'mortgage', value: 9000000 })

    const o = (await (await asEma.get('/api/wealth')).json()) as Overview
    expect(o.assets.find((a) => a.kind === 'mortgage')).toMatchObject({ debt: true, value: 9000000 })
    expect(o.totals).toEqual({ accounts: 200000, goals: 0, assets: 6000000, total: 6200000 })

    const s = (await (await asEma.get('/api/summary')).json()) as Summary
    expect(s.netWorth.current).toBe(6200000)
    expect(s.netWorth.parts).toEqual({ accounts: 200000, assets: 6000000 })
  })

  it('keeps a value history so past months use the value of the time', async () => {
    const { asEma } = await family()
    const asset = (await (await asEma.post('/api/wealth/assets', { name: 'Auto', kind: 'vehicle', value: 1200000, date: '2026-09-10' })).json()) as Asset
    await asEma.patch(`/api/wealth/assets/${asset.id}`, { value: 1000000, date: '2026-11-05' })

    const s = (await (await asEma.get('/api/summary?month=2026-11')).json()) as Summary
    const byMonth = new Map(s.netWorth.series.map((p) => [p.month, p.value]))
    expect(byMonth.get('2026-08')).toBe(0)
    expect(byMonth.get('2026-09')).toBe(1200000)
    expect(byMonth.get('2026-10')).toBe(1200000)
    expect(byMonth.get('2026-11')).toBe(1000000)

    const o = (await (await asEma.get('/api/wealth')).json()) as Overview
    expect(o.assets[0]).toMatchObject({ value: 1000000, updatedAt: '2026-11-05' })
    expect(o.assets[0]!.history).toHaveLength(2)
  })

  it('updating a value on the same day overwrites it, renaming keeps the history', async () => {
    const { asEma } = await family()
    const asset = (await (await asEma.post('/api/wealth/assets', { name: 'ETF', kind: 'investment', value: 500000, date: '2026-10-01' })).json()) as Asset
    await asEma.patch(`/api/wealth/assets/${asset.id}`, { value: 520000, date: '2026-10-01' })
    const renamed = (await (await asEma.patch(`/api/wealth/assets/${asset.id}`, { name: 'ETF mondo' })).json()) as Asset
    expect(renamed).toMatchObject({ name: 'ETF mondo', value: 520000 })
    expect(renamed.history).toHaveLength(1)
  })

  it('is private and validates the input', async () => {
    const { asEma, asLuca } = await family()
    const asset = (await (await asEma.post('/api/wealth/assets', { name: 'Gioielli', kind: 'valuables', value: 100000 })).json()) as Asset

    expect(((await (await asLuca.get('/api/wealth')).json()) as Overview).assets).toEqual([])
    expect((await asLuca.patch(`/api/wealth/assets/${asset.id}`, { value: 1 })).status).toBe(404)
    expect((await asLuca.del(`/api/wealth/assets/${asset.id}`)).status).toBe(404)

    expect((await asEma.post('/api/wealth/assets', { name: 'X', kind: 'property', value: 0 })).status).toBe(400)
    expect((await asEma.post('/api/wealth/assets', { name: 'X', kind: 'boat', value: 100 })).status).toBe(400)
    expect((await asEma.del(`/api/wealth/assets/${asset.id}`)).status).toBe(200)
    expect(((await (await asEma.get('/api/wealth')).json()) as Overview).assets).toEqual([])
  })

  it('counts the money in personal goals', async () => {
    const { asEma } = await family()
    const acc = (await (await asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 100000 })).json()) as { id: number }
    const goal = (await (await asEma.post('/api/goals', { name: 'Viaggio', target: 90000, scope: 'personal' })).json()) as { id: number }
    await asEma.post(`/api/goals/${goal.id}/contribute`, { accountId: acc.id, amount: 25000 })
    const o = (await (await asEma.get('/api/wealth')).json()) as Overview
    expect(o.totals).toMatchObject({ accounts: 75000, goals: 25000, total: 100000 })
  })
})
