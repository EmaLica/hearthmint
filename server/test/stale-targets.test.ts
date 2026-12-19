import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { family } from './helpers.ts'

describe('stale targets', () => {
  it('an approved request cannot land on an account the requester no longer has', async () => {
    const { asEma, asLuca, ema, luca } = await family()
    const lucaAcc = (await (await asLuca.post('/api/accounts', { name: 'Revolut', kind: 'checking', openingBalance: 1000 })).json()) as { id: number }
    await asLuca.post('/api/transactions', { id: randomUUID(), kind: 'expense', amount: 100, accountId: lucaAcc.id, date: '2026-11-20' })
    const emaAcc = (await (await asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 50000 })).json()) as { id: number }

    const req = (await (await asLuca.post('/api/requests', { toUserId: ema.id, amount: 2000, reason: 'Libri', toAccountId: lucaAcc.id })).json()) as { id: number }
    // il conto ha movimenti, quindi viene archiviato
    expect(((await (await asLuca.del(`/api/accounts/${lucaAcc.id}`)).json()) as { archived: boolean }).archived).toBe(true)

    const res = await asEma.post(`/api/requests/${req.id}/approve`, { fromAccountId: emaAcc.id })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'recipient_account_gone' })
    const accounts = (await (await asEma.get('/api/accounts')).json()) as { id: number; balance: number }[]
    expect(accounts.find((a) => a.id === emaAcc.id)!.balance).toBe(50000)
    void luca
  })

  it('a request still approves while the account is there', async () => {
    const { asEma, asLuca, ema } = await family()
    const lucaAcc = (await (await asLuca.post('/api/accounts', { name: 'Revolut', kind: 'checking', openingBalance: 0 })).json()) as { id: number }
    const emaAcc = (await (await asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 50000 })).json()) as { id: number }
    const req = (await (await asLuca.post('/api/requests', { toUserId: ema.id, amount: 2000, reason: 'Libri', toAccountId: lucaAcc.id })).json()) as { id: number }
    expect((await asEma.post(`/api/requests/${req.id}/approve`, { fromAccountId: emaAcc.id })).status).toBe(200)
  })
})
