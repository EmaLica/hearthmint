import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { todayLocal } from '@hearthmint/shared'
import { openDb, tx, type DB } from '../db/index.ts'
import { createUser } from '../users.ts'

export const DEMO_PASSWORD = 'demo-password'

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32
    return seed / 2 ** 32
  }
}

type Plan = {
  username: string
  name: string
  role: 'admin' | 'member'
  accounts: { name: string; kind: string; opening: number; key: string }[]
  salary?: { account: string; amount: number; day: number; category: string }
  spend: { category: string; account: string; perMonth: number; min: number; max: number; notes?: string[] }[]
  saveTo?: { from: string; to: string; amount: number }
}

const family: Plan[] = [
  {
    username: 'marco',
    name: 'Marco',
    role: 'admin',
    accounts: [
      { key: 'main', name: 'Conto Fineco', kind: 'checking', opening: 420000 },
      { key: 'cash', name: 'Contanti', kind: 'cash', opening: 12000 },
    ],
    salary: { account: 'main', amount: 235000, day: 27, category: 'Stipendio' },
    spend: [
      { category: 'Spesa', account: 'main', perMonth: 4, min: 3500, max: 11000, notes: ['Esselunga', 'Coop', 'Lidl'] },
      { category: 'Carburante', account: 'main', perMonth: 3, min: 5000, max: 7500, notes: ['Eni', 'Q8'] },
      { category: 'Bollette', account: 'main', perMonth: 2, min: 6000, max: 14000, notes: ['Luce', 'Gas', 'Internet'] },
      { category: 'Fuori casa', account: 'cash', perMonth: 2, min: 1500, max: 6000 },
      { category: 'Abbonamenti', account: 'main', perMonth: 1, min: 1299, max: 1299, notes: ['Sky'] },
    ],
    saveTo: { from: 'main', to: 'joint', amount: 40000 },
  },
  {
    username: 'giulia',
    name: 'Giulia',
    role: 'member',
    accounts: [
      { key: 'main', name: 'Conto BPER', kind: 'checking', opening: 210000 },
      { key: 'cash', name: 'Contanti', kind: 'cash', opening: 8000 },
    ],
    salary: { account: 'main', amount: 165000, day: 10, category: 'Stipendio' },
    spend: [
      { category: 'Spesa', account: 'main', perMonth: 5, min: 2000, max: 8000, notes: ['Conad', 'Mercato', 'Esselunga'] },
      { category: 'Salute', account: 'main', perMonth: 1, min: 1800, max: 9000, notes: ['Farmacia', 'Dentista'] },
      { category: 'Shopping', account: 'main', perMonth: 1, min: 2500, max: 12000 },
      { category: 'Casa', account: 'cash', perMonth: 1, min: 1500, max: 5000, notes: ['Brico', 'Ikea'] },
    ],
    saveTo: { from: 'main', to: 'joint', amount: 25000 },
  },
  {
    username: 'luca',
    name: 'Luca',
    role: 'member',
    accounts: [
      { key: 'main', name: 'Revolut', kind: 'checking', opening: 85000 },
      { key: 'cash', name: 'Contanti', kind: 'cash', opening: 4000 },
      { key: 'save', name: 'Salvadanaio', kind: 'savings', opening: 150000 },
    ],
    salary: { account: 'main', amount: 95000, day: 5, category: 'Stipendio' },
    spend: [
      { category: 'Fuori casa', account: 'main', perMonth: 6, min: 900, max: 3800, notes: ['Pizza', 'Sushi', 'Bar'] },
      { category: 'Trasporti', account: 'main', perMonth: 2, min: 250, max: 3900, notes: ['Treno', 'Abbonamento bus'] },
      { category: 'Svago', account: 'main', perMonth: 2, min: 1000, max: 6000, notes: ['Cinema', 'Concerto', 'Palestra'] },
      { category: 'Abbonamenti', account: 'main', perMonth: 2, min: 499, max: 1199, notes: ['Spotify', 'Netflix'] },
      { category: 'Istruzione', account: 'main', perMonth: 1, min: 1500, max: 6000, notes: ['Libri', 'Corso'] },
    ],
    saveTo: { from: 'main', to: 'save', amount: 15000 },
  },
  {
    username: 'sara',
    name: 'Sara',
    role: 'member',
    accounts: [
      { key: 'cash', name: 'Contanti', kind: 'cash', opening: 6000 },
      { key: 'card', name: 'Carta prepagata', kind: 'other', opening: 9000 },
    ],
    salary: { account: 'card', amount: 12000, day: 1, category: 'Paghetta' },
    spend: [
      { category: 'Fuori casa', account: 'cash', perMonth: 3, min: 400, max: 1500, notes: ['Gelato', 'Bar'] },
      { category: 'Shopping', account: 'card', perMonth: 1, min: 1500, max: 4500, notes: ['Zara', 'Libreria'] },
      { category: 'Svago', account: 'cash', perMonth: 1, min: 800, max: 2500 },
    ],
  },
]

export async function seedDemo(db: DB, opts: { today?: string } = {}) {
  if (db.prepare('SELECT 1 FROM users LIMIT 1').get()) throw new Error('database is not empty')
  const today = opts.today ?? todayLocal()
  const rand = rng(42)
  const now = new Date().toISOString()

  db.prepare(`INSERT INTO household (id, name, currency, locale, created_at) VALUES (1, 'Casa Rossi', 'EUR', 'it', ?)`).run(now)

  const users = new Map<string, number>()
  for (const p of family) {
    const { user } = await createUser(db, {
      name: p.name,
      username: p.username,
      password: DEMO_PASSWORD,
      role: p.role,
      locale: 'it',
    })
    users.set(p.username, user.id)
  }

  const [y, m] = today.split('-').map(Number) as [number, number]
  const months = Array.from({ length: 6 }, (_, i) => new Date(y, m - 6 + i, 1))
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

  tx(db, () => {
    const addAccount = db.prepare(
      `INSERT INTO accounts (name, kind, scope, opening_balance, created_at) VALUES (?, ?, 'personal', ?, ?)`,
    )
    const addOwner = db.prepare('INSERT INTO account_owners (account_id, user_id) VALUES (?, ?)')
    const addTx = db.prepare(
      `INSERT INTO transactions (id, account_id, created_by, kind, amount, category_id, date, note,
         transfer_account_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )

    const joint = Number(addAccount.run('Risparmi di casa', 'savings', 1200000, now).lastInsertRowid)
    addOwner.run(joint, users.get('marco')!)
    addOwner.run(joint, users.get('giulia')!)

    for (const p of family) {
      const uid = users.get(p.username)!
      const acc = new Map<string, number>([['joint', joint]])
      for (const a of p.accounts) {
        const id = Number(addAccount.run(a.name, a.kind, a.opening, now).lastInsertRowid)
        addOwner.run(id, uid)
        acc.set(a.key, id)
      }
      const cats = new Map(
        (db.prepare('SELECT id, name FROM categories WHERE user_id = ?').all(uid) as { id: number; name: string }[]).map(
          (c) => [c.name, c.id],
        ),
      )

      for (const start of months) {
        const last = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()
        const day = (d: number) => iso(new Date(start.getFullYear(), start.getMonth(), Math.min(d, last)))
        const ok = (d: string) => d <= today

        if (p.salary && ok(day(p.salary.day))) {
          addTx.run(randomUUID(), acc.get(p.salary.account)!, uid, 'income', p.salary.amount, cats.get(p.salary.category)!, day(p.salary.day), null, null, now, now)
        }
        if (p.saveTo && ok(day(28))) {
          addTx.run(randomUUID(), acc.get(p.saveTo.from)!, uid, 'transfer', p.saveTo.amount, null, day(28), null, acc.get(p.saveTo.to)!, now, now)
        }
        for (const sp of p.spend) {
          const count = Math.max(1, Math.round(sp.perMonth * (0.7 + rand() * 0.6)))
          for (let i = 0; i < count; i++) {
            const d = day(1 + Math.floor(rand() * last))
            if (!ok(d)) continue
            const amount = Math.round((sp.min + rand() * (sp.max - sp.min)) / 10) * 10 || sp.min
            const note = sp.notes ? sp.notes[Math.floor(rand() * sp.notes.length)]! : null
            addTx.run(randomUUID(), acc.get(sp.account)!, uid, 'expense', amount, cats.get(sp.category)!, d, note, null, now, now)
          }
        }
      }
    }
  })
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.env.HM_DATA_DIR ?? './data-demo'
  mkdirSync(dir, { recursive: true })
  const db = openDb(join(dir, 'hearthmint.db'))
  seedDemo(db)
    .then(() => console.log(`demo family ready in ${dir}. users: marco, giulia, luca, sara · password: ${DEMO_PASSWORD}`))
    .catch((err) => {
      console.error(err.message)
      process.exit(1)
    })
}
