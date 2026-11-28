import { describe, expect, it } from 'vitest'
import { addMember, family } from './helpers.ts'

type Goal = {
  id: number
  name: string
  target: number
  saved: number
  contributions: { user: { name: string }; amount: number; date: string }[]
}

describe('goals', () => {
  it('collect contributions without showing where they came from', async () => {
    const { app, asEma, asLuca } = await family()
    const giulia = await addMember(app, asEma, 'Giulia', 'giulia')
    const res = await asEma.post('/api/goals', { name: 'Vacanze Sardegna', target: 200000, dueDate: '2027-07-01' })
    expect(res.status).toBe(201)
    const goal = (await res.json()) as Goal

    const acc = (await (await asLuca.post('/api/accounts', { name: 'Revolut', kind: 'checking', openingBalance: 50000 })).json()) as {
      id: number
    }
    expect((await asLuca.post(`/api/goals/${goal.id}/contribute`, { accountId: acc.id, amount: 15000 })).status).toBe(201)

    const goals = (await (await giulia.as.get('/api/goals')).json()) as Goal[]
    expect(goals[0]).toMatchObject({ name: 'Vacanze Sardegna', saved: 15000 })
    expect(goals[0]!.contributions).toEqual([expect.objectContaining({ amount: 15000, user: expect.objectContaining({ name: 'Luca' }) })])
    expect(JSON.stringify(goals)).not.toContain('Revolut')

    const lucasAccounts = (await (await asLuca.get('/api/accounts')).json()) as { id: number; balance: number }[]
    expect(lucasAccounts.find((a) => a.id === acc.id)!.balance).toBe(35000)
  })

  it('goal accounts do not show up as normal family accounts', async () => {
    const { asEma } = await family()
    await asEma.post('/api/goals', { name: 'Divano', target: 90000 })
    const accounts = (await (await asEma.get('/api/accounts')).json()) as unknown[]
    expect(accounts).toEqual([])
  })

  it('refuses contributions from accounts you cannot use', async () => {
    const { asEma, asLuca } = await family()
    const goal = (await (await asEma.post('/api/goals', { name: 'Tv', target: 50000 })).json()) as Goal
    const emaAcc = (await (await asEma.post('/api/accounts', { name: 'Ema', kind: 'checking' })).json()) as { id: number }
    expect((await asLuca.post(`/api/goals/${goal.id}/contribute`, { accountId: emaAcc.id, amount: 100 })).status).toBe(404)
  })
})
