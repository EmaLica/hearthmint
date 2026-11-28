import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { family, firstCategory } from './helpers.ts'

type Summary = {
  balance: number
  spent: number
  byMember: { name: string; amount: number }[]
  byCategory: { name: string; amount: number }[]
  feed: Record<string, unknown>[]
}

describe('family summary', () => {
  it('shows house spending without exposing personal accounts', async () => {
    const { asEma, asLuca, luca } = await family()
    const casa = (await (await asEma.post('/api/accounts', { name: 'Casa', kind: 'checking', scope: 'family', openingBalance: 50000 })).json()) as { id: number }
    const lucaAcc = (await (await asLuca.post('/api/accounts', { name: 'Revolut', kind: 'checking', openingBalance: 90000 })).json()) as { id: number }
    const joint = (await (await asEma.post('/api/accounts', { name: 'Joint', kind: 'savings', openingBalance: 77700, ownerIds: [luca.id] })).json()) as { id: number }
    const spesaEma = await firstCategory(asEma, 'Spesa')
    const bolletteLuca = await firstCategory(asLuca, 'Bollette')

    await asEma.post('/api/transactions', { id: randomUUID(), kind: 'expense', amount: 3000, accountId: casa.id, categoryId: spesaEma, date: '2026-11-03' })
    await asLuca.post('/api/transactions', { id: randomUUID(), kind: 'expense', amount: 8000, accountId: lucaAcc.id, categoryId: bolletteLuca, date: '2026-11-05', forFamily: true, note: 'Luce' })
    await asLuca.post('/api/transactions', { id: randomUUID(), kind: 'expense', amount: 999, accountId: lucaAcc.id, date: '2026-11-06' })
    await asEma.post('/api/transactions', { id: randomUUID(), kind: 'expense', amount: 500, accountId: joint.id, date: '2026-11-06' })

    const s = (await (await asEma.get('/api/family/summary?month=2026-11')).json()) as Summary
    expect(s.balance).toBe(47000)
    expect(s.spent).toBe(11000)
    expect(s.byMember).toEqual([
      expect.objectContaining({ name: 'Luca', amount: 8000 }),
      expect.objectContaining({ name: 'Ema', amount: 3000 }),
    ])
    expect(s.byCategory.map((c) => c.name).sort()).toEqual(['Bollette', 'Spesa'])
    expect(s.feed).toHaveLength(2)
    const lucaItem = s.feed.find((f) => f.note === 'Luce')!
    expect(lucaItem).not.toHaveProperty('accountId')
    expect(lucaItem.accountName).toBeNull()
    expect(lucaItem.categoryName).toBe('Bollette')
    expect(JSON.stringify(s)).not.toContain('Revolut')
    expect(s.feed.find((f) => f.amount === 3000)!.accountName).toBe('Casa')
  })
})
