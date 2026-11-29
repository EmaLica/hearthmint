import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { addMember, client, emaLogin, family } from './helpers.ts'

const fcm = (n: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${n}`,
  keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
})

async function goalSetup() {
  const f = await family()
  const giulia = await addMember(f.app, f.asEma, 'Giulia', 'giulia')
  const goal = (await (await f.asEma.post('/api/goals', { name: 'Vacanze', target: 100000 })).json()) as { id: number }
  const luca = (await (await f.asLuca.post('/api/accounts', { name: 'Revolut', kind: 'checking', openingBalance: 50000 })).json()) as { id: number }
  const g = (await (await giulia.as.post('/api/accounts', { name: 'G', kind: 'checking' })).json()) as { id: number }
  await f.asLuca.post(`/api/goals/${goal.id}/contribute`, { accountId: luca.id, amount: 15000 })
  const goalAccountId = (f.db.prepare('SELECT account_id AS id FROM goals WHERE id = ?').get(goal.id) as { id: number }).id
  return { ...f, giulia, goal, lucaAcc: luca, giuliaAcc: g, goalAccountId }
}

describe('goal accounts are not regular accounts', () => {
  it('cannot be used as source or target of normal transactions', async () => {
    const { giulia, giuliaAcc, goalAccountId } = await goalSetup()
    const base = { id: randomUUID(), amount: 15000, date: '2026-11-27' }
    expect((await giulia.as.post('/api/transactions', { ...base, kind: 'transfer', accountId: goalAccountId, transferAccountId: giuliaAcc.id })).status).toBe(404)
    expect((await giulia.as.post('/api/transactions', { ...base, id: randomUUID(), kind: 'expense', accountId: goalAccountId })).status).toBe(404)
    expect((await giulia.as.get(`/api/accounts/${goalAccountId}`)).status).toBe(404)
  })

  it('contributions do not reveal the source account to others', async () => {
    const { giulia, asEma } = await goalSetup()
    for (const as of [giulia.as, asEma]) {
      const list = (await (await as.get('/api/transactions')).json()) as unknown[]
      expect(list).toEqual([])
      const s = (await (await as.get('/api/summary')).json()) as { recent: unknown[] }
      expect(s.recent).toEqual([])
    }
  })

  it('only the creator or the admin archives a goal, and only when empty', async () => {
    const { asEma, asLuca, goal } = await goalSetup()
    expect((await asLuca.del(`/api/goals/${goal.id}`)).status).toBe(403)
    expect((await asEma.del(`/api/goals/${goal.id}`)).status).toBe(409)
  })
})

describe('idempotent family actions', () => {
  it('paying the same due date twice pays once', async () => {
    const { asEma } = await family()
    const d = (await (await asEma.post('/api/deadlines', { name: 'Bollo', amount: 100, dueDate: '2026-01-31', recurrence: 'monthly' })).json()) as { id: number }
    const acc = (await (await asEma.post('/api/accounts', { name: 'C', kind: 'checking' })).json()) as { id: number }
    const pay = () => asEma.post(`/api/deadlines/${d.id}/pay`, { accountId: acc.id, dueDate: '2026-01-31' })
    expect((await pay()).status).toBe(201)
    expect((await pay()).status).toBe(409)
    const txs = (await (await asEma.get('/api/transactions')).json()) as unknown[]
    expect(txs).toHaveLength(1)
  })

  it('a retried contribution with the same id counts once', async () => {
    const { asLuca, goal, lucaAcc } = await goalSetup()
    const id = randomUUID()
    const send = () => asLuca.post(`/api/goals/${goal.id}/contribute`, { id, accountId: lucaAcc.id, amount: 1000 })
    expect((await send()).status).toBe(201)
    expect((await send()).status).toBe(200)
    const goals = (await (await asLuca.get('/api/goals')).json()) as { saved: number }[]
    expect(goals[0]!.saved).toBe(16000)
  })
})

describe('push hardening', () => {
  it('accepts only real push services, https, and a few per person', async () => {
    const { asEma } = await family()
    expect((await asEma.post('/api/push/subscribe', { ...fcm('x'), endpoint: 'http://192.168.1.1:8080/admin' })).status).toBe(400)
    expect((await asEma.post('/api/push/subscribe', { ...fcm('x'), endpoint: 'https://evil.example/push' })).status).toBe(400)
    expect((await asEma.post('/api/push/subscribe', { ...fcm('x'), keys: { p256dh: 'x', auth: 'y' } })).status).toBe(400)
    for (let i = 0; i < 10; i++) expect((await asEma.post('/api/push/subscribe', fcm(`n${i}`))).status).toBe(201)
    expect((await asEma.post('/api/push/subscribe', fcm('n10'))).status).toBe(429)
  })

  it('cannot steal another member subscription', async () => {
    const { asEma, asLuca } = await family()
    await asEma.post('/api/push/subscribe', fcm('ema'))
    expect((await asLuca.post('/api/push/subscribe', fcm('ema'))).status).toBe(409)
  })

  it('password recovery drops push subscriptions', async () => {
    const { app, token, db } = await import('./helpers.ts').then((h) => h.freshApp())
    const setup = await client(app).post('/api/setup', { token, household: { name: 'C', currency: 'EUR', locale: 'it' }, admin: emaLogin })
    const { recoveryCode } = (await setup.json()) as { recoveryCode: string }
    const { cookieFrom } = await import('./helpers.ts')
    await client(app, cookieFrom(setup)).post('/api/push/subscribe', fcm('ema'))
    await client(app).post('/api/auth/recover', { username: 'ema', recoveryCode, newPassword: 'brand-new-password' })
    expect((db.prepare('SELECT count(*) AS n FROM push_subscriptions').get() as { n: number }).n).toBe(0)
  })
})

describe('forwarded address', () => {
  it('uses the address added by the proxy, not the one the client wrote', async () => {
    const { app } = await family()
    const anon = client(app)
    let last = 0
    for (let i = 0; i < 25; i++) {
      const r = await anon.post('/api/auth/login', { username: `user${i}`, password: 'wrong-password' }, { 'x-forwarded-for': `${i}.1.1.1, 6.6.6.6` })
      last = r.status
    }
    expect(last).toBe(429)
  })
})

describe('for the family means expenses', () => {
  it('income is never shared with the family', async () => {
    const { asEma, asLuca } = await family()
    const acc = (await (await asLuca.post('/api/accounts', { name: 'R', kind: 'checking' })).json()) as { id: number }
    const t = (await (await asLuca.post('/api/transactions', { id: randomUUID(), kind: 'income', amount: 250000, accountId: acc.id, date: '2026-11-27', forFamily: true })).json()) as { forFamily: boolean }
    expect(t.forFamily).toBe(false)
    const s = (await (await asEma.get('/api/family/summary?month=2026-11')).json()) as { feed: unknown[] }
    expect(s.feed).toEqual([])
  })
})
