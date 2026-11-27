import { describe, expect, it } from 'vitest'
import { family } from './helpers.ts'

type Account = { id: number; name: string; balance: number; owners: number[]; scope: string }

describe('accounts', () => {
  it('are private to their owners', async () => {
    const { asEma, asLuca } = await family()
    const res = await asEma.post('/api/accounts', { name: 'Conto Ema', kind: 'checking', openingBalance: 50000 })
    expect(res.status).toBe(201)
    const acc = (await res.json()) as Account
    expect(acc.balance).toBe(50000)
    expect(acc.scope).toBe('personal')

    expect(await (await asLuca.get('/api/accounts')).json()).toEqual([])
    expect((await asLuca.get(`/api/accounts/${acc.id}`)).status).toBe(404)
    expect((await asLuca.patch(`/api/accounts/${acc.id}`, { name: 'mio' })).status).toBe(404)
    expect((await asLuca.del(`/api/accounts/${acc.id}`)).status).toBe(404)
  })

  it('can have more than one owner', async () => {
    const { asEma, asLuca, luca, ema } = await family()
    const acc = (await (
      await asEma.post('/api/accounts', { name: 'Cointestato', kind: 'savings', ownerIds: [luca.id] })
    ).json()) as Account
    expect(acc.owners.sort()).toEqual([ema.id, luca.id].sort())
    const lucas = (await (await asLuca.get('/api/accounts')).json()) as Account[]
    expect(lucas.map((a) => a.id)).toEqual([acc.id])
  })

  it('rejects unknown owners', async () => {
    const { asEma } = await family()
    const res = await asEma.post('/api/accounts', { name: 'X', kind: 'cash', ownerIds: [999] })
    expect(res.status).toBe(400)
  })

  it('renames and deletes', async () => {
    const { asEma } = await family()
    const acc = (await (await asEma.post('/api/accounts', { name: 'X', kind: 'cash' })).json()) as Account
    const renamed = (await (await asEma.patch(`/api/accounts/${acc.id}`, { name: 'Contanti' })).json()) as Account
    expect(renamed.name).toBe('Contanti')
    expect((await asEma.del(`/api/accounts/${acc.id}`)).status).toBe(200)
    expect(await (await asEma.get('/api/accounts')).json()).toEqual([])
  })
})
