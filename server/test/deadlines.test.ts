import { describe, expect, it } from 'vitest'
import { family } from './helpers.ts'

type Deadline = { id: number; name: string; dueDate: string; done: boolean; amount: number }

describe('deadlines', () => {
  it('are shared and move forward when paid', async () => {
    const { asEma, asLuca } = await family()
    const res = await asEma.post('/api/deadlines', {
      name: 'Bollo auto',
      amount: 18900,
      dueDate: '2026-01-31',
      recurrence: 'monthly',
      kind: 'car',
    })
    expect(res.status).toBe(201)
    const d = (await res.json()) as Deadline
    const seen = (await (await asLuca.get('/api/deadlines')).json()) as Deadline[]
    expect(seen.map((x) => x.name)).toEqual(['Bollo auto'])

    const acc = (await (await asLuca.post('/api/accounts', { name: 'Mio', kind: 'checking' })).json()) as { id: number }
    const paid = (await (await asLuca.post(`/api/deadlines/${d.id}/pay`, { accountId: acc.id, date: '2026-01-30', dueDate: '2026-01-31' })).json()) as {
      deadline: Deadline
      transaction: { amount: number; forFamily: boolean; note: string }
    }
    expect(paid.transaction).toMatchObject({ amount: 18900, forFamily: true, note: 'Bollo auto' })
    expect(paid.deadline.dueDate).toBe('2026-02-28')

    const again = (await (await asLuca.post(`/api/deadlines/${d.id}/pay`, { accountId: acc.id, amount: 20000, dueDate: '2026-02-28' })).json()) as {
      deadline: Deadline
    }
    expect(again.deadline.dueDate).toBe('2026-03-31')
  })

  it('one-off deadlines are done after paying', async () => {
    const { asEma } = await family()
    const d = (await (
      await asEma.post('/api/deadlines', { name: 'Revisione', amount: 7900, dueDate: '2026-12-10', recurrence: 'none' })
    ).json()) as Deadline
    const casa = (await (await asEma.post('/api/accounts', { name: 'Casa', kind: 'checking', scope: 'family' })).json()) as {
      id: number
    }
    const paid = (await (await asEma.post(`/api/deadlines/${d.id}/pay`, { accountId: casa.id, dueDate: '2026-12-10' })).json()) as {
      deadline: Deadline
      transaction: { forFamily: boolean }
    }
    expect(paid.deadline.done).toBe(true)
    expect(paid.transaction.forFamily).toBe(false)
  })

  it('cannot be paid from someone else account', async () => {
    const { asEma, asLuca } = await family()
    const d = (await (
      await asEma.post('/api/deadlines', { name: 'TARI', amount: 21000, dueDate: '2026-12-16', recurrence: 'annual' })
    ).json()) as Deadline
    const emaAcc = (await (await asEma.post('/api/accounts', { name: 'Ema', kind: 'checking' })).json()) as { id: number }
    expect((await asLuca.post(`/api/deadlines/${d.id}/pay`, { accountId: emaAcc.id, dueDate: '2026-12-16' })).status).toBe(404)
  })

  it('can be edited and removed', async () => {
    const { asEma, asLuca } = await family()
    const d = (await (
      await asEma.post('/api/deadlines', { name: 'IMU', amount: 30000, dueDate: '2026-12-16', recurrence: 'semiannual' })
    ).json()) as Deadline
    const upd = (await (await asLuca.patch(`/api/deadlines/${d.id}`, { amount: 31000 })).json()) as Deadline
    expect(upd.amount).toBe(31000)
    expect((await asEma.del(`/api/deadlines/${d.id}`)).status).toBe(200)
    expect(await (await asEma.get('/api/deadlines')).json()).toEqual([])
  })
})
