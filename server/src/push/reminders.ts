import { todayLocal } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { listDeadlines } from '../deadlines/routes.ts'
import type { Pusher } from './service.ts'
import type { Net } from '../net/safe-fetch.ts'
import { runPauseReminders, runPriceChecks } from '../wishes/reminders.ts'

function daysBetween(a: string, b: string) {
  const [ay, am, ad] = a.split('-').map(Number) as [number, number, number]
  const [by, bm, bd] = b.split('-').map(Number) as [number, number, number]
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000)
}

const euro = (cents: number) =>
  new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' }).format(cents / 100)

export async function runDeadlineReminders(db: DB, pusher: Pusher, today = todayLocal()) {
  for (const d of listDeadlines(db)) {
    const days = daysBetween(today, d.dueDate)
    if (days > d.remindDays || days < 0) continue
    const key = `deadline:${d.id}:${d.dueDate}`
    const { changes } = db
      .prepare('INSERT OR IGNORE INTO notifications_sent (key, sent_at) VALUES (?, ?)')
      .run(key, new Date().toISOString())
    if (!changes) continue
    const when = days === 0 ? 'oggi' : days === 1 ? 'domani' : `tra ${days} giorni`
    await pusher.notifyAll({
      title: `${d.name} scade ${when}`,
      body: `${euro(d.amount)} · ${d.dueDate.split('-').reverse().join('/')}`,
      url: '/home/deadlines',
      tag: key,
    })
  }
}

export async function runPersonalPaymentReminders(db: DB, pusher: Pusher, today = todayLocal()) {
  const payments = db.prepare(
    `SELECT o.id, o.due_date AS dueDate, o.amount, p.user_id AS userId, p.name
     FROM personal_payment_occurrences o JOIN personal_payments p ON p.id = o.payment_id
     WHERE p.active = 1 AND o.status = 'pending' AND o.due_date <= ? ORDER BY o.due_date`,
  ).all(today) as { id: number; dueDate: string; amount: number; userId: number; name: string }[]
  for (const p of payments) {
    const key = `personal-payment:${p.id}:${p.dueDate}`
    const { changes } = db
      .prepare('INSERT OR IGNORE INTO notifications_sent (key, sent_at) VALUES (?, ?)')
      .run(key, new Date().toISOString())
    if (!changes) continue
    await pusher.notifyUser(p.userId, {
      title: `${p.name} da pagare`,
      body: `${euro(p.amount)} · ${p.dueDate.split('-').reverse().join('/')}`,
      url: '/payments',
      tag: key,
    })
  }
}

// quello che può aspettare non sveglia nessuno
const awake = (hour = new Date().getHours()) => hour >= 8 && hour < 21

export function startReminders(db: DB, pusher: Pusher, net?: Net) {
  const run = () => Promise.all([
    runDeadlineReminders(db, pusher),
    runPersonalPaymentReminders(db, pusher),
    ...(awake() ? [runPauseReminders(db, pusher), runPriceChecks(db, pusher, net)] : []),
  ]).catch((err) => console.error('reminders', err))
  setTimeout(run, 10_000)
  return setInterval(run, 60 * 60 * 1000)
}
