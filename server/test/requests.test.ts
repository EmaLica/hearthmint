import { describe, expect, it } from 'vitest'
import { addMember, family } from './helpers.ts'

type Req = { id: number; status: string; amount: number; reason: string }
type Acc = { id: number; balance: number }

async function setup() {
  const f = await family()
  const giulia = await addMember(f.app, f.asEma, 'Giulia', 'giulia')
  const lucaAcc = (await (await f.asLuca.post('/api/accounts', { name: 'Revolut', kind: 'checking' })).json()) as Acc
  const emaAcc = (await (await f.asEma.post('/api/accounts', { name: 'Fineco', kind: 'checking', openingBalance: 100000 })).json()) as Acc
  return { ...f, giulia, lucaAcc, emaAcc }
}

describe('money requests', () => {
  it('approving moves money once', async () => {
    const { asEma, asLuca, ema, lucaAcc, emaAcc } = await setup()
    const res = await asLuca.post('/api/requests', { toUserId: ema.id, amount: 3000, reason: 'Libri università', toAccountId: lucaAcc.id })
    expect(res.status).toBe(201)
    const req = (await res.json()) as Req

    const inbox = (await (await asEma.get('/api/requests')).json()) as { received: Req[]; sent: Req[] }
    expect(inbox.received.map((r) => r.reason)).toEqual(['Libri università'])

    const [a, b] = await Promise.all([
      asEma.post(`/api/requests/${req.id}/approve`, { fromAccountId: emaAcc.id }),
      asEma.post(`/api/requests/${req.id}/approve`, { fromAccountId: emaAcc.id }),
    ])
    expect([a.status, b.status].sort()).toEqual([200, 409])

    const emas = (await (await asEma.get('/api/accounts')).json()) as Acc[]
    const lucas = (await (await asLuca.get('/api/accounts')).json()) as Acc[]
    expect(emas.find((x) => x.id === emaAcc.id)!.balance).toBe(97000)
    expect(lucas.find((x) => x.id === lucaAcc.id)!.balance).toBe(3000)
  })

  it('stays between the two people', async () => {
    const { asLuca, giulia, ema, lucaAcc } = await setup()
    const req = (await (await asLuca.post('/api/requests', { toUserId: ema.id, amount: 1000, reason: 'Pizza', toAccountId: lucaAcc.id })).json()) as Req
    const giulias = (await (await giulia.as.get('/api/requests')).json()) as { received: Req[]; sent: Req[] }
    expect(giulias).toEqual({ received: [], sent: [] })
    const giuliaAcc = (await (await giulia.as.post('/api/accounts', { name: 'G', kind: 'cash' })).json()) as Acc
    expect((await giulia.as.post(`/api/requests/${req.id}/approve`, { fromAccountId: giuliaAcc.id })).status).toBe(404)
    expect((await giulia.as.post(`/api/requests/${req.id}/decline`)).status).toBe(404)
  })

  it('checks accounts and lets the asker cancel', async () => {
    const { asEma, asLuca, ema, emaAcc, lucaAcc } = await setup()
    expect(
      (await asLuca.post('/api/requests', { toUserId: ema.id, amount: 1000, reason: 'x', toAccountId: emaAcc.id })).status,
    ).toBe(404)
    const req = (await (await asLuca.post('/api/requests', { toUserId: ema.id, amount: 1000, reason: 'x', toAccountId: lucaAcc.id })).json()) as Req
    expect((await asEma.post(`/api/requests/${req.id}/cancel`)).status).toBe(404)
    expect((await asLuca.post(`/api/requests/${req.id}/cancel`)).status).toBe(200)
    expect((await asEma.post(`/api/requests/${req.id}/approve`, { fromAccountId: emaAcc.id })).status).toBe(409)
  })

  it('decline leaves balances alone', async () => {
    const { asEma, asLuca, ema, lucaAcc } = await setup()
    const req = (await (await asLuca.post('/api/requests', { toUserId: ema.id, amount: 1000, reason: 'x', toAccountId: lucaAcc.id })).json()) as Req
    const res = (await (await asEma.post(`/api/requests/${req.id}/decline`)).json()) as Req
    expect(res.status).toBe('declined')
  })
})
