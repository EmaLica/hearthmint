import { describe, expect, it } from 'vitest'
import { family } from './helpers.ts'
import { createPusher } from '../src/push/service.ts'
import { runDeadlineReminders, runPersonalPaymentReminders } from '../src/push/reminders.ts'

function fakeSender() {
  const sent: { endpoint: string; payload: { title: string; body: string } }[] = []
  return {
    sent,
    send: async (sub: { endpoint: string }, payload: string) => {
      sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) })
    },
  }
}

describe('push', () => {
  it('stores subscriptions and exposes the public key', async () => {
    const { asEma } = await family()
    const { key } = (await (await asEma.get('/api/push/key')).json()) as { key: string }
    expect(key.length).toBeGreaterThan(40)
    const res = await asEma.post('/api/push/subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/ema',
      keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
    })
    expect(res.status).toBe(201)
  })

  it('reminds about a deadline only once', async () => {
    const { db, asEma, asLuca } = await family()
    await asEma.post('/api/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/ema', keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } })
    await asLuca.post('/api/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/luca', keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } })
    await asEma.post('/api/deadlines', { name: 'Bollo auto', amount: 21800, dueDate: '2026-12-02', recurrence: 'annual', remindDays: 7 })
    await asEma.post('/api/deadlines', { name: 'Lontana', amount: 100, dueDate: '2027-03-01', recurrence: 'none' })

    const fake = fakeSender()
    const pusher = createPusher(db, fake.send)
    await runDeadlineReminders(db, pusher, '2026-11-27')
    await runDeadlineReminders(db, pusher, '2026-11-27')
    expect(fake.sent.map((s) => s.endpoint).sort()).toEqual(['https://fcm.googleapis.com/fcm/send/ema', 'https://fcm.googleapis.com/fcm/send/luca'])
    expect(fake.sent[0]!.payload.title).toContain('Bollo auto')
  })

  it('reminds only the payment owner and only once per due occurrence', async () => {
    const { db, asEma, asLuca } = await family()
    await asEma.post('/api/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/ema', keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } })
    await asLuca.post('/api/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/luca', keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } })
    await asEma.post('/api/payments', { name: 'Internet', amount: 2500, dueDate: '2026-11-26', recurrence: 'none', bookingMode: 'on_payment' })

    const fake = fakeSender()
    const pusher = createPusher(db, fake.send)
    await runPersonalPaymentReminders(db, pusher, '2026-11-27')
    await runPersonalPaymentReminders(db, pusher, '2026-11-27')
    expect(fake.sent).toHaveLength(1)
    expect(fake.sent[0]!.endpoint).toBe('https://fcm.googleapis.com/fcm/send/ema')
    expect(fake.sent[0]!.payload.title).toContain('Internet')
  })

  it('drops subscriptions the push service says are gone', async () => {
    const { db, asEma, ema } = await family()
    await asEma.post('/api/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/old', keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } })
    const pusher = createPusher(db, async () => {
      throw Object.assign(new Error('gone'), { statusCode: 410 })
    })
    await pusher.notifyUser(ema.id, { title: 't', body: 'b' })
    const { n } = db.prepare('SELECT count(*) AS n FROM push_subscriptions').get() as { n: number }
    expect(n).toBe(0)
  })
})
