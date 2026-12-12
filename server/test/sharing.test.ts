import { describe, expect, it } from 'vitest'
import { family } from './helpers.ts'

type Shared = {
  user: { name: string }
  mode: string
  total: number
  accounts?: { name: string; balance: number }[]
  goals?: number
  assets?: { name: string; value: number; debt: boolean }[]
}

async function setup() {
  const ctx = await family()
  await ctx.asEma.post('/api/accounts', { name: 'Conto', kind: 'checking', openingBalance: 150000 })
  await ctx.asEma.post('/api/wealth/assets', { name: 'Casa', kind: 'property', value: 10000000 })
  await ctx.asEma.post('/api/wealth/assets', { name: 'Mutuo', kind: 'mortgage', value: 4000000 })
  return ctx
}

const seenBy = async (as: Awaited<ReturnType<typeof setup>>['asLuca']) => (await (await as.get('/api/wealth/family')).json()) as Shared[]

describe('wealth sharing', () => {
  it('shares nothing by default', async () => {
    const { asEma, asLuca } = await setup()
    expect(await (await asEma.get('/api/wealth/sharing')).json()).toEqual({ mode: 'none' })
    expect(await seenBy(asLuca)).toEqual([])
  })

  it('total mode shows only the sum', async () => {
    const { asEma, asLuca } = await setup()
    expect((await asEma.put('/api/wealth/sharing', { mode: 'total' })).status).toBe(200)
    const [ema] = await seenBy(asLuca)
    expect(ema).toEqual({ user: expect.objectContaining({ name: 'Ema' }), mode: 'total', total: 6150000 })
  })

  it('detail mode adds accounts and assets, never transactions', async () => {
    const { asEma, asLuca } = await setup()
    await asEma.put('/api/wealth/sharing', { mode: 'detail' })
    const [ema] = await seenBy(asLuca)
    expect(ema!.accounts).toEqual([{ name: 'Conto', kind: 'checking', balance: 150000 }])
    expect(ema!.assets).toEqual([
      { name: 'Casa', kind: 'property', debt: false, value: 10000000 },
      { name: 'Mutuo', kind: 'mortgage', debt: true, value: 4000000 },
    ])
    expect(JSON.stringify(ema)).not.toContain('transactions')
  })

  it('does not list me to myself and can be turned off again', async () => {
    const { asEma, asLuca } = await setup()
    await asEma.put('/api/wealth/sharing', { mode: 'total' })
    expect(await seenBy(asEma)).toEqual([])
    await asEma.put('/api/wealth/sharing', { mode: 'none' })
    expect(await seenBy(asLuca)).toEqual([])
    expect((await asEma.put('/api/wealth/sharing', { mode: 'everyone' })).status).toBe(400)
  })
})
