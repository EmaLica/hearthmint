import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { family } from './helpers.ts'

describe('input fixes', () => {
  it('rejects dates that do not exist', async () => {
    const { asEma } = await family()
    const acc = (await (await asEma.post('/api/accounts', { name: 'Conto', kind: 'checking' })).json()) as { id: number }
    const base = { id: randomUUID(), kind: 'expense', amount: 100, accountId: acc.id }
    expect((await asEma.post('/api/transactions', { ...base, date: '2026-02-31' })).status).toBe(400)
    expect((await asEma.post('/api/transactions', { ...base, date: '2028-02-29' })).status).toBe(201)
    expect((await asEma.post('/api/deadlines', { name: 'Bollo', amount: 100, dueDate: '2026-11-31' })).status).toBe(400)
    expect((await asEma.post('/api/goals', { name: 'Viaggio', target: 1000, dueDate: '2027-06-31' })).status).toBe(400)
    expect((await asEma.post('/api/payments', { name: 'Rata', amount: 100, dueDate: '2026-09-31', recurrence: 'none', bookingMode: 'on_payment' })).status).toBe(400)
  })

  it('answers 400, not 500, for a deadline with an unknown owner', async () => {
    const { asEma } = await family()
    const body = { name: 'TARI', amount: 20000, dueDate: '2026-12-16', responsibleId: 999 }
    expect((await asEma.post('/api/deadlines', body)).status).toBe(400)
    const ok = (await (await asEma.post('/api/deadlines', { ...body, responsibleId: undefined })).json()) as { id: number }
    expect((await asEma.patch(`/api/deadlines/${ok.id}`, { responsibleId: 999 })).status).toBe(400)
  })
})
