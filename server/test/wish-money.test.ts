import { describe, expect, it } from 'vitest'
import { addDays, lastMonths, todayLocal } from '@hearthmint/shared'
import { addAccount, addWish, balanceOf, family, firstCategory, type Wish } from './helpers.ts'

type Client = Awaited<ReturnType<typeof family>>['asEma']
type Afford = {
  balance: number
  pending: number
  reserve: number
  available: number
  missing: number | null
  outcome: string | null
  margin: { income: number; expense: number; house: number; average: number } | null
  month: string | null
  problem: string | null
}

const today = todayLocal()
const past = lastMonths(4, today.slice(0, 7)).slice(0, 3)
const read = async <T = Wish>(res: Response | Promise<Response>) => (await (await res).json()) as T
const afford = (as: Client, id: number) => read<Afford>(as.get(`/api/wishes/${id}/afford`))
const move = (as: Client, body: Record<string, unknown>) =>
  as.post('/api/transactions', { id: crypto.randomUUID(), date: today, ...body })

describe('can I afford it', () => {
  it('uses spendable accounts, leaves out goals and savings, and shows every step', async () => {
    const { asEma } = await family()
    const main = await addAccount(asEma, 100000)
    await addAccount(asEma, 5000, 'cash')
    await addAccount(asEma, 3000, 'other')
    await addAccount(asEma, 900000, 'savings')
    await addAccount(asEma, 700000, 'checking', { scope: 'family' })
    const wish = await addWish(asEma, { option: { price: 60000 } })
    const linked = await read(asEma.post(`/api/wishes/${wish.id}/goal`))
    await asEma.post(`/api/goals/${linked.goal!.id}/contribute`, { accountId: main, amount: 20000 })

    expect(await afford(asEma, wish.id)).toMatchObject({ balance: 88000, pending: 0, reserve: 0, available: 88000, missing: 40000, outcome: 'yes' })
    await asEma.put('/api/wishes/settings', { reserve: 50000 })
    expect(await afford(asEma, wish.id)).toMatchObject({ available: 38000, outcome: 'reserve' })
    await asEma.put('/api/wishes/settings', { reserve: 0 })
    await move(asEma, { kind: 'expense', amount: 60000, accountId: main })
    expect(await afford(asEma, wish.id)).toMatchObject({ available: 28000, outcome: 'no' })
  })

  it('subtracts payments due in 30 days once, whatever the booking mode', async () => {
    const { asEma } = await family()
    const accountId = await addAccount(asEma, 100000)
    const pay = (name: string, amount: number, dueDate: string, bookingMode: string) =>
      asEma.post('/api/payments', { name, amount, dueDate, recurrence: 'none', bookingMode, accountId })
    await pay('Scaduto', 1000, addDays(today, -3), 'on_payment')
    await pay('Vicino', 2000, addDays(today, 30), 'on_payment')
    await pay('Lontano', 4000, addDays(today, 31), 'on_payment')
    await pay('Già contato', 8000, addDays(today, 5), 'immediate')
    const wish = await addWish(asEma)
    expect(await afford(asEma, wish.id)).toMatchObject({ balance: 92000, pending: 3000, available: 89000 })
  })

  it('needs three full months before guessing a date', async () => {
    const { asEma } = await family()
    const accountId = await addAccount(asEma, 0)
    const wish = await addWish(asEma, { option: { price: 100000 } })
    expect(await afford(asEma, wish.id)).toMatchObject({ margin: null, month: null, problem: 'short_history' })
    await move(asEma, { kind: 'income', amount: 90000, accountId, date: `${past[1]}-10` })
    expect(await afford(asEma, wish.id)).toMatchObject({ month: null, problem: 'short_history' })
  })

  it('divides what is missing by the average, counting money sent to the house account', async () => {
    const { asEma } = await family()
    const accountId = await addAccount(asEma, 0)
    const savings = await addAccount(asEma, 0, 'savings')
    const house = await addAccount(asEma, 0, 'checking', { scope: 'family' })
    for (const m of past) {
      await move(asEma, { kind: 'income', amount: 100000, accountId, date: `${m}-05` })
      await move(asEma, { kind: 'expense', amount: 40000, accountId, date: `${m}-06` })
      await move(asEma, { kind: 'transfer', amount: 20000, accountId, transferAccountId: savings, date: `${m}-07` })
      await move(asEma, { kind: 'transfer', amount: 30000, accountId, transferAccountId: house, date: `${m}-08` })
    }
    await move(asEma, { kind: 'income', amount: 999900, accountId })
    const wish = await addWish(asEma, { option: { price: 70000 } })
    const res = await afford(asEma, wish.id)
    expect(res.margin).toEqual({ income: 300000, expense: 120000, house: 90000, average: 30000 })
    const [y, m] = today.split('-').map(Number) as [number, number]
    const expected = new Date(y, m - 1 + 3, 1)
    expect(res.month).toBe(`${expected.getFullYear()}-${String(expected.getMonth() + 1).padStart(2, '0')}`)
  })

  it('does not invent a date when nothing is left at the end of the month', async () => {
    const { asEma } = await family()
    const accountId = await addAccount(asEma, 0)
    await move(asEma, { kind: 'income', amount: 1000, accountId, date: `${past[0]}-05` })
    await move(asEma, { kind: 'expense', amount: 1000, accountId, date: `${past[2]}-05` })
    const wish = await addWish(asEma)
    expect(await afford(asEma, wish.id)).toMatchObject({ margin: { average: 0 }, month: null, problem: 'no_margin' })
    await move(asEma, { kind: 'expense', amount: 5000, accountId, date: `${past[1]}-05` })
    expect(await afford(asEma, wish.id)).toMatchObject({ month: null, problem: 'no_margin' })
  })

  it('has no answer without a price', async () => {
    const { asEma } = await family()
    const wish = await addWish(asEma, { option: undefined })
    expect(await afford(asEma, wish.id)).toMatchObject({ missing: null, outcome: null, month: null })
  })
})

describe('wish goal', () => {
  it('creates a personal goal with the same target and leaves it alone when the price changes', async () => {
    const { asEma, asLuca } = await family()
    const wish = await addWish(asEma)
    const linked = await read(asEma.post(`/api/wishes/${wish.id}/goal`))
    expect(linked.goal).toMatchObject({ target: 40000, saved: 0 })
    expect((await asEma.post(`/api/wishes/${wish.id}/goal`)).status).toBe(409)
    const cheaper = await read(asEma.patch(`/api/wishes/${wish.id}/options/${wish.parts[0]!.options[0]!.id}`, { price: 30000 }))
    expect(cheaper).toMatchObject({ remaining: 30000, goal: { target: 40000 } })
    expect(await read(asLuca.get('/api/goals?scope=personal'))).toEqual([])
  })

  it('links only my personal goals, one wish each', async () => {
    const { asEma, asLuca } = await family()
    const goal = async (as: Client, scope: string) => (await read<{ id: number }>(as.post('/api/goals', { name: 'G', target: 100, scope }))).id
    const [a, b] = [await addWish(asEma), await addWish(asEma)]
    const mine = await goal(asEma, 'personal')
    const link = async (id: number, goalId: number) => (await asEma.post(`/api/wishes/${id}/goal`, { goalId })).status
    expect(await link(a.id, await goal(asEma, 'family'))).toBe(404)
    expect(await link(a.id, await goal(asLuca, 'personal'))).toBe(404)
    expect(await link(a.id, mine)).toBe(201)
    expect(await link(b.id, mine)).toBe(409)
    expect((await read(asEma.del(`/api/wishes/${a.id}/goal`))).goal).toBeNull()
    expect(await link(b.id, mine)).toBe(201)
  })

  it('cannot start from a wish without a total', async () => {
    const { asEma } = await family()
    const wish = await addWish(asEma, { option: undefined })
    expect((await asEma.post(`/api/wishes/${wish.id}/goal`)).status).toBe(409)
  })
})

describe('buying a wish', () => {
  async function ready(saved: number) {
    const f = await family()
    const accountId = await addAccount(f.asEma, 100000)
    const wish = await addWish(f.asEma)
    const goalId = (await read(f.asEma.post(`/api/wishes/${wish.id}/goal`))).goal!.id
    if (saved) await f.asEma.post(`/api/goals/${goalId}/contribute`, { accountId, amount: saved })
    const goals = () => read<{ id: number; saved: number }[]>(f.asEma.get('/api/goals?scope=personal'))
    const snapshot = async () => JSON.stringify([
      await balanceOf(f.asEma, accountId), await goals(), await read(f.asEma.get(`/api/wishes/${wish.id}`)),
      f.db.prepare('SELECT id, amount FROM transactions ORDER BY id').all(),
    ])
    return { ...f, accountId, wish, goalId, goals, snapshot, path: `/api/wishes/${wish.id}/purchase` }
  }
  const input = (accountId: number, patch = {}) => ({ id: crypto.randomUUID(), accountId, amount: 38000, date: today, ...patch })

  it('moves the money back, books the expense, closes wish and goal', async () => {
    const { asEma, accountId, goals, path } = await ready(38000)
    const categoryId = await firstCategory(asEma, 'Shopping')
    const body = input(accountId, { categoryId })
    const res = await asEma.post(path, body)
    expect(res.status).toBe(201)
    expect(await read(res)).toMatchObject({ status: 'bought', spent: 38000, total: 38000, partial: false })
    expect(await balanceOf(asEma, accountId)).toBe(62000)
    expect(await goals()).toEqual([])

    expect((await asEma.post(path, body)).status).toBe(200)
    expect(await balanceOf(asEma, accountId)).toBe(62000)
    expect((await asEma.post(path, { ...body, amount: 1 })).status).toBe(409)
    expect((await asEma.post(path, input(accountId))).status).toBe(409)

    const expenses = await read<{ kind: string; amount: number; categoryId: number; forFamily: boolean }[]>(asEma.get('/api/transactions'))
    expect(expenses.filter((t) => t.kind === 'expense')).toEqual([expect.objectContaining({ amount: 38000, categoryId, forFamily: false })])
  })

  it('keeps the goal open when money is left in it', async () => {
    const { asEma, accountId, goals, path } = await ready(50000)
    await asEma.post(path, input(accountId))
    expect(await goals()).toEqual([expect.objectContaining({ saved: 12000 })])
    expect(await balanceOf(asEma, accountId)).toBe(50000)
  })

  it('takes the rest from the account when the goal is short', async () => {
    const { asEma, accountId, goals, path } = await ready(10000)
    await asEma.post(path, input(accountId))
    expect(await goals()).toEqual([])
    expect(await balanceOf(asEma, accountId)).toBe(62000)
  })

  it('undoes everything, once, and a stale retry does not buy again', async () => {
    const { asEma, asLuca, accountId, snapshot, wish, path } = await ready(38000)
    const before = await snapshot()
    const body = input(accountId)
    await asEma.post(path, body)
    const undo = `/api/wishes/${wish.id}/purchases/${body.id}/undo`
    expect((await asLuca.post(undo)).status).toBe(404)
    expect((await asEma.post(undo)).status).toBe(200)
    expect(await snapshot()).toBe(before)
    expect((await asEma.post(undo)).status).toBe(200)
    expect(await snapshot()).toBe(before)
    expect((await asEma.post(path, body)).status).toBe(409)
    expect(await snapshot()).toBe(before)
  })

  it('can be undone even if the expense was deleted from the transactions', async () => {
    const { db, asEma, accountId, snapshot, wish, path } = await ready(38000)
    const before = await snapshot()
    const body = input(accountId)
    await asEma.post(path, body)
    const { id } = db.prepare(`SELECT id FROM transactions WHERE kind = 'expense'`).get() as { id: string }
    expect((await asEma.del(`/api/transactions/${id}`)).status).toBe(200)
    await asEma.post(`/api/wishes/${wish.id}/purchases/${body.id}/undo`)
    expect(await snapshot()).toBe(before)
  })

  it('leaves no trace when something fails halfway', async () => {
    const { db, asEma, accountId, snapshot, path } = await ready(38000)
    const before = await snapshot()
    db.exec(`CREATE TRIGGER broken BEFORE UPDATE OF archived ON goals BEGIN SELECT RAISE(ABORT, 'broken'); END`)
    expect((await asEma.post(path, input(accountId))).status).toBe(500)
    expect(await snapshot()).toBe(before)
    db.exec('DROP TRIGGER broken')
    expect((await asEma.post(path, input(accountId))).status).toBe(201)
  })

  it('refuses accounts and categories that are not mine', async () => {
    const { asEma, asLuca, snapshot, accountId, path } = await ready(0)
    const before = await snapshot()
    const luca = await addAccount(asLuca)
    const house = await addAccount(asEma, 0, 'checking', { scope: 'family' })
    for (const id of [luca, house]) expect((await asEma.post(path, input(id))).status).toBe(404)
    const categoryId = await firstCategory(asLuca, 'Shopping')
    expect((await asEma.post(path, input(accountId, { categoryId }))).status).toBe(404)
    expect((await asLuca.post(path, input(luca))).status).toBe(404)
    expect(await snapshot()).toBe(before)
  })

  it('buys a part at a time and can undo the first after the last', async () => {
    const { asEma } = await family()
    const accountId = await addAccount(asEma, 300000)
    const wish = await addWish(asEma, { name: 'Bici', option: { title: 'Telaio', price: 100000 } })
    const two = await read(asEma.post(`/api/wishes/${wish.id}/parts`, { name: 'Ruote' }))
    await asEma.post(`/api/wishes/${wish.id}/parts/${two.parts[1]!.id}/options`, { title: 'Ruote', price: 50000 })
    const goalId = (await read(asEma.post(`/api/wishes/${wish.id}/goal`))).goal!.id
    await asEma.post(`/api/goals/${goalId}/contribute`, { accountId, amount: 120000 })

    const path = `/api/wishes/${wish.id}/purchase`
    const first = input(accountId, { amount: 95000, partIds: [two.parts[0]!.id] })
    expect(await read(asEma.post(path, first))).toMatchObject({ status: 'active', spent: 95000, remaining: 50000, total: 145000, missing: 25000, goal: { saved: 25000 } })
    expect((await asEma.post(path, input(accountId, { partIds: [two.parts[0]!.id] }))).status).toBe(409)
    expect((await asEma.del(`/api/wishes/${wish.id}/parts/${two.parts[0]!.id}`)).status).toBe(409)
    expect(await read(asEma.post(path, input(accountId, { amount: 50000 })))).toMatchObject({ status: 'bought', spent: 145000 })
    expect(await balanceOf(asEma, accountId)).toBe(155000)

    const undone = await read(asEma.post(`/api/wishes/${wish.id}/purchases/${first.id}/undo`))
    expect(undone).toMatchObject({ status: 'active', spent: 50000, remaining: 100000, goal: { id: goalId, saved: 95000 } })
    expect(await balanceOf(asEma, accountId)).toBe(155000)
  })

  it('a bought wish is reopened only by undoing the purchase', async () => {
    const { asEma, accountId, wish, path } = await ready(0)
    await asEma.post(path, input(accountId))
    expect((await asEma.patch(`/api/wishes/${wish.id}`, { status: 'active' })).status).toBe(409)
  })
})

describe('wish planner', () => {
  it('remembers order and amount without moving money', async () => {
    const { db, asEma, asLuca } = await family()
    const a = await addWish(asEma, { name: 'A', priority: 'low' })
    const b = await addWish(asEma, { name: 'B', priority: 'high' })
    const other = await addWish(asLuca)
    const names = async () => (await read<{ items: { name: string }[] }>(asEma.get('/api/wishes/plan'))).items.map((i) => i.name)
    expect(await names()).toEqual(['B', 'A'])
    expect((await asEma.put('/api/wishes/plan', { monthly: 15000, order: [a.id, b.id, other.id] })).status).toBe(200)
    expect(await names()).toEqual(['A', 'B'])
    expect(db.prepare('SELECT position FROM wishes WHERE id = ?').get(other.id)).toEqual({ position: null })
    expect(db.prepare('SELECT count(*) AS n FROM transactions').get()).toEqual({ n: 0 })
    await asEma.put('/api/wishes/settings', { reserve: 100 })
    expect(await read(asEma.get('/api/wishes/plan'))).toMatchObject({ monthly: 15000 })
  })
})
