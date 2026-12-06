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

  it('personal goals are private and their money still counts as mine', async () => {
    const { asEma, asLuca } = await family()
    const acc = (await (await asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 100000 })).json()) as { id: number }
    const created = await asEma.post('/api/goals', { name: 'Laptop', target: 150000, scope: 'personal' })
    expect(created.status).toBe(201)
    const goal = (await created.json()) as Goal & { scope: string }
    expect(goal.scope).toBe('personal')

    expect((await asEma.post(`/api/goals/${goal.id}/contribute`, { accountId: acc.id, amount: 40000 })).status).toBe(201)

    const mine = (await (await asEma.get('/api/goals?scope=personal')).json()) as Goal[]
    expect(mine).toEqual([expect.objectContaining({ name: 'Laptop', saved: 40000 })])
    expect(await (await asEma.get('/api/goals')).json()).toEqual([])
    expect(await (await asLuca.get('/api/goals?scope=personal')).json()).toEqual([])
    expect((await asLuca.post(`/api/goals/${goal.id}/contribute`, { accountId: acc.id, amount: 100 })).status).toBe(404)
    expect((await asLuca.del(`/api/goals/${goal.id}`)).status).toBe(404)

    const summary = (await (await asEma.get('/api/summary')).json()) as { netWorth: { current: number } }
    expect(summary.netWorth.current).toBe(100000)
  })

  it('family goal money leaves my net worth, a personal goal keeps it', async () => {
    const { asEma } = await family()
    const acc = (await (await asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 100000 })).json()) as { id: number }
    const shared = (await (await asEma.post('/api/goals', { name: 'Vacanza', target: 90000 })).json()) as Goal
    await asEma.post(`/api/goals/${shared.id}/contribute`, { accountId: acc.id, amount: 30000 })
    const s = (await (await asEma.get('/api/summary')).json()) as { netWorth: { current: number } }
    expect(s.netWorth.current).toBe(70000)
  })

  it('withdraws from a goal and then lets it be archived', async () => {
    const { asEma } = await family()
    const acc = (await (await asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 50000 })).json()) as { id: number }
    const goal = (await (await asEma.post('/api/goals', { name: 'Bici', target: 80000, scope: 'personal' })).json()) as Goal
    await asEma.post(`/api/goals/${goal.id}/contribute`, { accountId: acc.id, amount: 20000 })

    expect((await asEma.del(`/api/goals/${goal.id}`)).status).toBe(409)
    expect((await asEma.post(`/api/goals/${goal.id}/withdraw`, { accountId: acc.id, amount: 25000 })).status).toBe(409)
    expect((await asEma.post(`/api/goals/${goal.id}/withdraw`, { accountId: acc.id, amount: 20000 })).status).toBe(201)

    const accounts = (await (await asEma.get('/api/accounts')).json()) as { id: number; balance: number }[]
    expect(accounts.find((a) => a.id === acc.id)!.balance).toBe(50000)
    expect((await asEma.del(`/api/goals/${goal.id}`)).status).toBe(200)
  })

  it('a family goal withdrawal is visible only to whoever receives it', async () => {
    const { asEma, asLuca } = await family()
    const acc = (await (await asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 50000 })).json()) as { id: number }
    const goal = (await (await asEma.post('/api/goals', { name: 'Tv', target: 80000 })).json()) as Goal
    await asEma.post(`/api/goals/${goal.id}/contribute`, { accountId: acc.id, amount: 20000, date: '2026-11-10' })
    await asEma.post(`/api/goals/${goal.id}/withdraw`, { accountId: acc.id, amount: 5000, date: '2026-11-12' })

    const mine = (await (await asEma.get('/api/transactions?month=2026-11')).json()) as { date: string }[]
    expect(mine.map((t) => t.date).sort()).toEqual(['2026-11-10', '2026-11-12'])
    expect(await (await asLuca.get('/api/transactions?month=2026-11')).json()).toEqual([])
    expect((await asLuca.post(`/api/goals/${goal.id}/withdraw`, { accountId: acc.id, amount: 100 })).status).toBe(403)
  })

  it('edits name, target and due date', async () => {
    const { asEma } = await family()
    const goal = (await (await asEma.post('/api/goals', { name: 'Moto', target: 100000, dueDate: '2027-05-01', scope: 'personal' })).json()) as Goal
    const res = await asEma.patch(`/api/goals/${goal.id}`, { target: 120000, dueDate: null })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ name: 'Moto', target: 120000, dueDate: null })
  })
})
