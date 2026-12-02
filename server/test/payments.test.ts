import { describe, expect, it } from 'vitest'
import { todayLocal } from '@hearthmint/shared'
import { family } from './helpers.ts'

type Account = { id: number; balance: number }

describe('personal payments', () => {
  it('records a planned payment only when payment is confirmed', async () => {
    const { asEma } = await family()
    const account = (await (await asEma.post('/api/accounts', { name: 'Revolut', kind: 'checking', openingBalance: 5000 })).json()) as Account
    const created = await asEma.post('/api/payments', {
      name: 'Abbonamento',
      amount: 1299,
      dueDate: '2026-12-10',
      recurrence: 'none',
      bookingMode: 'on_payment',
    })
    expect(created.status).toBe(201)
    const payment = (await created.json()) as { id: number; occurrenceId: number; status: string }
    expect(payment.status).toBe('pending')
    expect(((await (await asEma.get('/api/accounts')).json()) as Account[]).find((a) => a.id === account.id)?.balance).toBe(5000)

    const confirmed = await asEma.post(`/api/payments/${payment.id}/pay`, { occurrenceId: payment.occurrenceId, accountId: account.id, date: '2026-12-10' })
    expect(confirmed.status).toBe(200)
    expect(((await (await asEma.get('/api/accounts')).json()) as Account[]).find((a) => a.id === account.id)?.balance).toBe(3701)
    expect((await asEma.get('/api/transactions?month=2026-12')).status).toBe(200)
    expect((await asEma.post(`/api/payments/${payment.id}/pay`, { occurrenceId: payment.occurrenceId, accountId: account.id })).status).toBe(409)
    expect(((await (await asEma.get('/api/transactions?month=2026-12')).json()) as unknown[])).toHaveLength(1)
  })

  it('books immediately, then updates the same movement to the actual payment date', async () => {
    const { asEma } = await family()
    const account = (await (await asEma.post('/api/accounts', { name: 'Revolut', kind: 'checking', openingBalance: 5000 })).json()) as Account
    const res = await asEma.post('/api/payments', {
      name: 'Quota', amount: 1000, dueDate: '2027-01-15', recurrence: 'none', bookingMode: 'immediate', accountId: account.id,
    })
    expect(res.status).toBe(201)
    const payment = (await res.json()) as { id: number; occurrenceId: number }
    expect(((await (await asEma.get('/api/accounts')).json()) as Account[]).find((a) => a.id === account.id)?.balance).toBe(4000)
    expect(((await (await asEma.get(`/api/summary?month=${todayLocal().slice(0, 7)}`)).json()) as { netWorth: { current: number } }).netWorth.current).toBe(4000)

    await asEma.post(`/api/payments/${payment.id}/pay`, {
      occurrenceId: payment.occurrenceId, amount: 900, accountId: account.id, date: '2026-11-28',
    })
    expect(((await (await asEma.get('/api/accounts')).json()) as Account[]).find((a) => a.id === account.id)?.balance).toBe(4100)
    const txs = (await (await asEma.get('/api/transactions?month=2026-11')).json()) as { amount: number; date: string }[]
    expect(txs).toHaveLength(1)
    expect(txs[0]).toMatchObject({ amount: 900, date: '2026-11-28' })
  })

  it('advances recurring payments from the due-date anchor and keeps them private', async () => {
    const { asEma, asLuca } = await family()
    const account = (await (await asEma.post('/api/accounts', { name: 'Revolut', kind: 'checking', openingBalance: 10000 })).json()) as Account
    const res = await asEma.post('/api/payments', {
      name: 'Musica', amount: 500, dueDate: '2026-01-31', recurrence: 'monthly', bookingMode: 'on_payment',
    })
    const payment = (await res.json()) as { id: number; occurrenceId: number }
    expect(await (await asLuca.get('/api/payments')).json()).toEqual([])
    expect((await asLuca.post(`/api/payments/${payment.id}/pay`, { occurrenceId: payment.occurrenceId, accountId: account.id })).status).toBe(404)

    await asEma.post(`/api/payments/${payment.id}/pay`, { occurrenceId: payment.occurrenceId, accountId: account.id, date: '2026-01-31' })
    let current = ((await (await asEma.get('/api/payments')).json()) as { dueDate: string; occurrenceId: number }[])[0]!
    expect(current.dueDate).toBe('2026-02-28')
    expect((await asEma.post(`/api/payments/${payment.id}/pay`, { occurrenceId: payment.occurrenceId, accountId: account.id })).status).toBe(409)
    await asEma.post(`/api/payments/${payment.id}/pay`, { occurrenceId: current.occurrenceId, accountId: account.id, date: current.dueDate })
    current = ((await (await asEma.get('/api/payments')).json()) as { dueDate: string; occurrenceId: number }[])[0]!
    expect(current.dueDate).toBe('2026-03-31')
  })

  it('removes an immediately booked movement when the payment is cancelled', async () => {
    const { asEma } = await family()
    const account = (await (await asEma.post('/api/accounts', { name: 'Revolut', kind: 'checking', openingBalance: 5000 })).json()) as Account
    const res = await asEma.post('/api/payments', {
      name: 'Da annullare', amount: 500, dueDate: todayLocal(), recurrence: 'none', bookingMode: 'immediate', accountId: account.id,
    })
    const payment = (await res.json()) as { id: number }
    expect((await asEma.del(`/api/payments/${payment.id}`)).status).toBe(200)
    expect(((await (await asEma.get('/api/accounts')).json()) as Account[]).find((a) => a.id === account.id)?.balance).toBe(5000)
  })

  it('keeps an immediate recurring booking when only the name is edited', async () => {
    const { asEma } = await family()
    const account = (await (await asEma.post('/api/accounts', { name: 'Revolut', kind: 'checking', openingBalance: 5000 })).json()) as Account
    const res = await asEma.post('/api/payments', {
      name: 'Cloud', amount: 1000, dueDate: '2026-12-01', recurrence: 'monthly', bookingMode: 'immediate', accountId: account.id,
    })
    const created = (await res.json()) as { id: number }
    await asEma.patch(`/api/payments/${created.id}`, { name: 'Cloud storage' })
    const saved = ((await (await asEma.get('/api/payments')).json()) as { recurrence: string; bookingMode: string; name: string }[])[0]!
    expect(saved).toMatchObject({ name: 'Cloud storage', recurrence: 'monthly', bookingMode: 'immediate' })
    expect(((await (await asEma.get('/api/accounts')).json()) as Account[]).find((a) => a.id === account.id)?.balance).toBe(4000)
    expect(((await (await asEma.get(`/api/transactions?month=${todayLocal().slice(0, 7)}`)).json()) as unknown[])).toHaveLength(1)
  })
})
