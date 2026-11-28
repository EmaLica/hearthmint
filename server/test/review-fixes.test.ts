import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { client, cookieFrom, emaLogin, family, freshApp, household } from './helpers.ts'

type Acc = { id: number; balance: number }

describe('transfers touching a shared account', () => {
  it('cannot be changed by a co-owner who cannot see the other side', async () => {
    const { asEma, asLuca, luca } = await family()
    const joint = (await (
      await asEma.post('/api/accounts', { name: 'Joint', kind: 'savings', ownerIds: [luca.id] })
    ).json()) as Acc
    const lucaPrivate = (await (
      await asLuca.post('/api/accounts', { name: 'Mio', kind: 'checking', openingBalance: 10000 })
    ).json()) as Acc
    const emaPrivate = (await (await asEma.post('/api/accounts', { name: 'Ema', kind: 'checking' })).json()) as Acc
    const { id } = (await (
      await asLuca.post('/api/transactions', {
        id: randomUUID(),
        kind: 'transfer',
        amount: 5000,
        accountId: lucaPrivate.id,
        transferAccountId: joint.id,
        date: '2026-11-27',
      })
    ).json()) as { id: string }

    expect((await asEma.patch(`/api/transactions/${id}`, { accountId: emaPrivate.id })).status).toBe(404)
    expect((await asEma.del(`/api/transactions/${id}`)).status).toBe(404)
    const mine = (await (await asLuca.get('/api/accounts')).json()) as Acc[]
    expect(mine.find((a) => a.id === lucaPrivate.id)!.balance).toBe(5000)
  })
})

describe('shared accounts', () => {
  it('a co-owner can leave instead of deleting it for everyone', async () => {
    const { asEma, asLuca, luca } = await family()
    const gift = (await (
      await asEma.post('/api/accounts', { name: 'Gift', kind: 'other', ownerIds: [luca.id] })
    ).json()) as Acc
    expect((await asLuca.del(`/api/accounts/${gift.id}`)).status).toBe(200)
    expect(await (await asLuca.get('/api/accounts')).json()).toEqual([])
    const emas = (await (await asEma.get('/api/accounts')).json()) as Acc[]
    expect(emas.map((a) => a.id)).toEqual([gift.id])
  })
})

describe('session cookie behind a tls proxy', () => {
  it('is secure when the proxy says https', async () => {
    const { app } = await family()
    const res = await client(app).post(
      '/api/auth/login',
      { username: 'ema', password: emaLogin.password },
      { 'x-forwarded-proto': 'https' },
    )
    expect(res.headers.get('set-cookie')).toMatch(/Secure/)
  })
})

describe('login limits', () => {
  it('a stranger cannot lock out a family member from another address', async () => {
    const { app } = await family()
    const anon = client(app)
    for (let i = 0; i < 6; i++) {
      await anon.post('/api/auth/login', { username: 'ema', password: 'wrong-password' }, { 'x-forwarded-for': '6.6.6.6' })
    }
    const res = await anon.post(
      '/api/auth/login',
      { username: 'ema', password: emaLogin.password },
      { 'x-forwarded-for': '10.0.0.2' },
    )
    expect(res.status).toBe(200)
  })

  it('limits one address trying many usernames', async () => {
    const { app } = await family()
    const anon = client(app)
    const statuses: number[] = []
    for (let i = 0; i < 25; i++) {
      const r = await anon.post(
        '/api/auth/login',
        { username: `user${i}`, password: 'wrong-password' },
        { 'x-forwarded-for': '6.6.6.6' },
      )
      statuses.push(r.status)
    }
    expect(statuses.at(-1)).toBe(429)
  })
})

describe('setup races', () => {
  it('two parallel setups give one admin and a 409', async () => {
    const { app, token, db } = freshApp()
    const anon = client(app)
    const [a, b] = await Promise.all([
      anon.post('/api/setup', { token, household, admin: emaLogin }),
      anon.post('/api/setup', { token, household, admin: { ...emaLogin, username: 'other' } }),
    ])
    expect([a.status, b.status].sort()).toEqual([201, 409])
    const { n } = db.prepare('SELECT count(*) AS n FROM users').get() as { n: number }
    expect(n).toBe(1)
    expect(cookieFrom(a.status === 201 ? a : b)).toMatch(/hm_session/)
  })
})
