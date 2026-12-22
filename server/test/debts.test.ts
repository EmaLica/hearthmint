import { describe, expect, it } from 'vitest'
import { addDays, todayLocal } from '@hearthmint/shared'
import { family } from './helpers.ts'

type Overview = { assets: { id: number; name: string; value: number }[]; totals: { accounts: number; assets: number; total: number } }
type Paid = { name: string; amount: number; date: string }

async function withDebt(value = 3800) {
  const f = await family()
  const account = (await (await f.asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 100000 })).json()) as { id: number }
  const debt = (await (await f.asEma.post('/api/wealth/assets', { name: 'Sushi', kind: 'debt', value })).json()) as { id: number }
  const overview = async () => (await (await f.asEma.get('/api/wealth')).json()) as Overview
  const history = async () => (await (await f.asEma.get('/api/payments/history')).json()) as Paid[]
  return { ...f, accountId: account.id, debtId: debt.id, overview, history }
}

describe('paying a debt', () => {
  it('takes the money from the account and leaves the net worth unchanged', async () => {
    const { asEma, accountId, debtId, overview, history } = await withDebt(10000)
    const before = (await overview()).totals.total
    expect((await asEma.post(`/api/wealth/assets/${debtId}/pay`, { amount: 4000, accountId })).status).toBe(200)

    const o = await overview()
    expect(o.assets[0]!.value).toBe(6000)
    expect(o.totals).toMatchObject({ accounts: 96000, assets: -6000, total: before })
    expect(await history()).toMatchObject([{ name: 'Sushi', amount: 4000, date: todayLocal() }])
  })

  it('drops the debt once it is settled and brings it back if the transaction is deleted', async () => {
    const { asEma, accountId, debtId, overview, history } = await withDebt()
    await asEma.post(`/api/wealth/assets/${debtId}/pay`, { amount: 3800, accountId })
    expect((await overview()).assets).toEqual([])

    const [t] = (await (await asEma.get('/api/transactions')).json()) as { id: string; note: string }[]
    expect(t!.note).toBe('Sushi')
    await asEma.del(`/api/transactions/${t!.id}`)
    expect((await overview()).assets).toMatchObject([{ name: 'Sushi', value: 3800 }])
    expect(await history()).toEqual([])
  })

  it('refuses more than what is owed, future dates and things that are not debts', async () => {
    const { asEma, accountId, debtId } = await withDebt()
    const pay = async (id: number, body: object) => (await asEma.post(`/api/wealth/assets/${id}/pay`, { accountId, amount: 100, ...body })).status
    expect(await pay(debtId, { amount: 3801 })).toBe(400)
    expect(await pay(debtId, { date: addDays(todayLocal(), 1) })).toBe(400)
    const car = (await (await asEma.post('/api/wealth/assets', { name: 'Auto', kind: 'vehicle', value: 5000 })).json()) as { id: number }
    expect(await pay(car.id, {})).toBe(404)
  })

  it('keeps debts and accounts of other people out of reach', async () => {
    const { asEma, asLuca, accountId, debtId } = await withDebt()
    const his = (await (await asLuca.post('/api/accounts', { name: 'Suo', kind: 'cash' })).json()) as { id: number }
    expect((await asLuca.post(`/api/wealth/assets/${debtId}/pay`, { amount: 100, accountId: his.id })).status).toBe(404)
    expect((await asEma.post(`/api/wealth/assets/${debtId}/pay`, { amount: 100, accountId: his.id })).status).toBe(404)
    expect((await asEma.post(`/api/wealth/assets/${debtId}/pay`, { amount: 100, accountId })).status).toBe(200)
    expect(await (await asLuca.get('/api/payments/history')).json()).toEqual([])
  })
})

describe('payment history', () => {
  it('still shows a one-off payment after it was paid', async () => {
    const { asEma, accountId, history } = await withDebt()
    const p = (await (await asEma.post('/api/payments', { name: 'Tassa', amount: 5000, dueDate: todayLocal() })).json()) as { id: number; occurrenceId: number }
    await asEma.post(`/api/payments/${p.id}/pay`, { occurrenceId: p.occurrenceId, accountId })
    expect(await history()).toMatchObject([{ name: 'Tassa', amount: 5000 }])
  })
})
