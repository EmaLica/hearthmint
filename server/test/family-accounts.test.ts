import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { addMember, family, firstCategory } from './helpers.ts'

describe('family accounts', () => {
  it('are shared, but people only edit their own entries', async () => {
    const { app, asEma, asLuca } = await family()
    const giulia = await addMember(app, asEma, 'Giulia', 'giulia')
    const res = await asEma.post('/api/accounts', { name: 'Casa', kind: 'checking', scope: 'family' })
    expect(res.status).toBe(201)
    const casa = (await res.json()) as { id: number; scope: string; owners: number[] }
    expect(casa.scope).toBe('family')
    expect(casa.owners).toEqual([])

    const lucas = (await (await asLuca.get('/api/accounts')).json()) as { id: number }[]
    expect(lucas.map((a) => a.id)).toContain(casa.id)

    const tx = {
      id: randomUUID(),
      kind: 'expense',
      amount: 4200,
      accountId: casa.id,
      categoryId: await firstCategory(asLuca, 'Spesa'),
      date: '2026-11-20',
    }
    expect((await asLuca.post('/api/transactions', tx)).status).toBe(201)
    expect((await giulia.as.patch(`/api/transactions/${tx.id}`, { amount: 1 })).status).toBe(404)
    expect((await giulia.as.del(`/api/transactions/${tx.id}`)).status).toBe(404)
    expect((await asEma.patch(`/api/transactions/${tx.id}`, { amount: 4300 })).status).toBe(200)
    expect((await asLuca.patch(`/api/transactions/${tx.id}`, { note: 'Coop' })).status).toBe(200)
  })

  it('only the admin removes a family account', async () => {
    const { asEma, asLuca } = await family()
    const casa = (await (await asEma.post('/api/accounts', { name: 'Casa', kind: 'checking', scope: 'family' })).json()) as {
      id: number
    }
    expect((await asLuca.del(`/api/accounts/${casa.id}`)).status).toBe(403)
    expect((await asLuca.patch(`/api/accounts/${casa.id}`, { name: 'x' })).status).toBe(403)
    expect((await asEma.del(`/api/accounts/${casa.id}`)).status).toBe(200)
  })
})
