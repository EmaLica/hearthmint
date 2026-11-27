import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { family } from './helpers.ts'

type Cat = { id: number; kind: string; name: string }

async function setup() {
  const f = await family()
  const acc = (await (await f.asEma.post('/api/accounts', { name: 'Conto', kind: 'checking' })).json()) as {
    id: number
  }
  const cash = (await (await f.asEma.post('/api/accounts', { name: 'Contanti', kind: 'cash' })).json()) as {
    id: number
  }
  const cats = (await (await f.asEma.get('/api/categories')).json()) as Cat[]
  const spesa = cats.find((c) => c.name === 'Spesa')!
  const stipendio = cats.find((c) => c.name === 'Stipendio')!
  return { ...f, acc, cash, spesa, stipendio }
}

const expense = (accountId: number, categoryId: number, extra: object = {}) => ({
  id: randomUUID(),
  kind: 'expense',
  amount: 1250,
  accountId,
  categoryId,
  date: '2026-11-27',
  ...extra,
})

describe('transactions', () => {
  it('cannot be written to someone else account', async () => {
    const { asLuca, acc, spesa } = await setup()
    expect((await asLuca.post('/api/transactions', expense(acc.id, spesa.id))).status).toBe(404)
  })

  it('validates transfers and category kinds', async () => {
    const { asEma, acc, spesa, stipendio } = await setup()
    const base = { id: randomUUID(), amount: 100, accountId: acc.id, date: '2026-11-27' }
    expect((await asEma.post('/api/transactions', { ...base, kind: 'transfer' })).status).toBe(400)
    expect(
      (await asEma.post('/api/transactions', { ...base, kind: 'transfer', transferAccountId: acc.id })).status,
    ).toBe(400)
    expect(
      (await asEma.post('/api/transactions', { ...base, kind: 'expense', categoryId: stipendio.id })).status,
    ).toBe(400)
    expect((await asEma.post('/api/transactions', { ...base, kind: 'expense', categoryId: spesa.id })).status).toBe(
      201,
    )
  })

  it('treats a retry with the same id as the same transaction', async () => {
    const { asEma, acc, spesa } = await setup()
    const t = expense(acc.id, spesa.id)
    const first = await asEma.post('/api/transactions', t)
    const second = await asEma.post('/api/transactions', t)
    expect(first.status).toBe(201)
    expect(second.status).toBe(200)
    expect(await second.json()).toEqual(await first.json())
    const list = (await (await asEma.get('/api/transactions?month=2026-11')).json()) as unknown[]
    expect(list).toHaveLength(1)
    expect((await asEma.post('/api/transactions', { ...t, amount: 999 })).status).toBe(409)
  })

  it('hides other people transactions', async () => {
    const { asEma, asLuca, acc, spesa } = await setup()
    const { id } = (await (await asEma.post('/api/transactions', expense(acc.id, spesa.id))).json()) as { id: string }
    expect(await (await asLuca.get('/api/transactions?month=2026-11')).json()).toEqual([])
    expect((await asLuca.patch(`/api/transactions/${id}`, { amount: 1 })).status).toBe(404)
    expect((await asLuca.del(`/api/transactions/${id}`)).status).toBe(404)
  })

  it('updates and deletes', async () => {
    const { asEma, acc, spesa } = await setup()
    const { id } = (await (await asEma.post('/api/transactions', expense(acc.id, spesa.id))).json()) as { id: string }
    const upd = (await (await asEma.patch(`/api/transactions/${id}`, { amount: 2000, note: 'Esselunga' })).json()) as {
      amount: number
      note: string
    }
    expect(upd).toMatchObject({ amount: 2000, note: 'Esselunga' })
    expect((await asEma.del(`/api/transactions/${id}`)).status).toBe(200)
    expect(await (await asEma.get('/api/transactions?month=2026-11')).json()).toEqual([])
  })

  it('moves balances', async () => {
    const { asEma, acc, cash, spesa } = await setup()
    await asEma.post('/api/transactions', expense(acc.id, spesa.id))
    await asEma.post('/api/transactions', {
      id: randomUUID(),
      kind: 'transfer',
      amount: 5000,
      accountId: acc.id,
      transferAccountId: cash.id,
      date: '2026-11-27',
    })
    const accounts = (await (await asEma.get('/api/accounts')).json()) as { id: number; balance: number }[]
    expect(accounts.find((a) => a.id === acc.id)!.balance).toBe(-6250)
    expect(accounts.find((a) => a.id === cash.id)!.balance).toBe(5000)
  })
})
