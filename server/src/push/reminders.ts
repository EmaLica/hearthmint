import { todayLocal } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { listDeadlines } from '../deadlines/routes.ts'
import type { Pusher } from './service.ts'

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

export function startReminders(db: DB, pusher: Pusher) {
  const run = () => runDeadlineReminders(db, pusher).catch((err) => console.error('reminders', err))
  setTimeout(run, 10_000)
  return setInterval(run, 60 * 60 * 1000)
}
