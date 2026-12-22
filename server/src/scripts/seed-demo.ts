import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { addDays, addMonths, todayLocal } from '@hearthmint/shared'
import { openDb, tx, type DB } from '../db/index.ts'
import { createUser } from '../users.ts'
import { addOption, addPart, updateOption, findOption } from '../wishes/queries.ts'
import { translateDemo } from './seed-demo-en.ts'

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
      { key: 'main', name: 'Fineco', kind: 'checking', opening: 420000 },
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
      { key: 'main', name: 'BPER', kind: 'checking', opening: 210000 },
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
      `INSERT INTO accounts (name, kind, scope, opening_balance, created_at) VALUES (?, ?, ?, ?, ?)`,
    )
    const addOwner = db.prepare('INSERT INTO account_owners (account_id, user_id) VALUES (?, ?)')
    const addTx = db.prepare(
      `INSERT INTO transactions (id, account_id, created_by, kind, amount, category_id, date, note,
         transfer_account_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )

    const joint = Number(addAccount.run('Risparmi di casa', 'savings', 'personal', 1200000, now).lastInsertRowid)
    addOwner.run(joint, users.get('marco')!)
    addOwner.run(joint, users.get('giulia')!)

    for (const p of family) {
      const uid = users.get(p.username)!
      const acc = new Map<string, number>([['joint', joint]])
      for (const a of p.accounts) {
        const id = Number(addAccount.run(a.name, a.kind, 'personal', a.opening, now).lastInsertRowid)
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

    // spazio famiglia
    const marco = users.get('marco')!
    const giulia = users.get('giulia')!
    const luca = users.get('luca')!
    const sara = users.get('sara')!
    const catOf = (uid: number, name: string) =>
      (db.prepare('SELECT id FROM categories WHERE user_id = ? AND name = ?').get(uid, name) as { id: number }).id
    const casa = Number(addAccount.run('Spese di casa', 'checking', 'family', 150000, now).lastInsertRowid)
    const shared = [
      { uid: marco, cat: 'Bollette', min: 6000, max: 13000, notes: ['Luce', 'Gas', 'Acqua'] },
      { uid: giulia, cat: 'Spesa', min: 4000, max: 12000, notes: ['Esselunga', 'Coop'] },
      { uid: marco, cat: 'Casa', min: 2000, max: 9000, notes: ['Idraulico', 'Brico'] },
    ]
    for (const start of months) {
      const last = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()
      const day = (d: number) => iso(new Date(start.getFullYear(), start.getMonth(), Math.min(d, last)))
      if (day(2) <= today) {
        addTx.run(randomUUID(), acc0(marco), marco, 'transfer', 50000, null, day(2), 'Quota casa', casa, now, now)
        addTx.run(randomUUID(), acc0(giulia), giulia, 'transfer', 35000, null, day(2), 'Quota casa', casa, now, now)
      }
      for (const sh of shared) {
        for (let i = 0; i < 2; i++) {
          const d = day(3 + Math.floor(rand() * (last - 3)))
          if (d > today) continue
          const amount = Math.round((sh.min + rand() * (sh.max - sh.min)) / 10) * 10
          addTx.run(randomUUID(), casa, sh.uid, 'expense', amount, catOf(sh.uid, sh.cat), d, sh.notes[Math.floor(rand() * sh.notes.length)]!, null, now, now)
        }
      }
      const pd = day(12)
      if (pd <= today) {
        insertForFamily(acc0(luca), luca, 2400, catOf(luca, 'Spesa'), pd, 'Pane e latte')
      }
    }

    function acc0(uid: number) {
      return (db.prepare(`SELECT a.id FROM accounts a JOIN account_owners o ON o.account_id = a.id
        WHERE o.user_id = ? AND a.kind = 'checking' AND a.scope = 'personal' LIMIT 1`).get(uid) as { id: number } | undefined)?.id
        ?? (db.prepare(`SELECT a.id FROM accounts a JOIN account_owners o ON o.account_id = a.id WHERE o.user_id = ? LIMIT 1`).get(uid) as { id: number }).id
    }
    function insertForFamily(accountId: number, uid: number, amount: number, categoryId: number, date: string, note: string) {
      db.prepare(
        `INSERT INTO transactions (id, account_id, created_by, kind, amount, category_id, date, note, for_family, created_at, updated_at)
         VALUES (?, ?, ?, 'expense', ?, ?, ?, ?, 1, ?, ?)`,
      ).run(randomUUID(), accountId, uid, amount, categoryId, date, note, now, now)
    }

    const addDeadline = db.prepare(
      `INSERT INTO deadlines (name, amount, due_date, recurrence, anchor_day, kind, responsible_id, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    const soon = (days: number) => {
      const d = new Date(y, m - 1, Number(today.slice(8, 10)) + days)
      return iso(d)
    }
    for (const [name, amount, due, rec, kind, who] of [
      ['Bollo auto', 21800, soon(5), 'annual', 'car', marco],
      ['Assicurazione auto', 64000, soon(19), 'annual', 'insurance', marco],
      ['TARI', 31200, soon(12), 'semiannual', 'tax', giulia],
      ['IMU seconda rata', 48000, soon(19), 'semiannual', 'tax', marco],
      ['Revisione Panda', 7900, addMonths(today, 2, 10), 'none', 'car', luca],
      ['Abbonamento palestra Sara', 3500, soon(25), 'monthly', 'health', giulia],
    ] as const) {
      addDeadline.run(name, amount, due, rec, Number(due.slice(8, 10)), kind, who, marco, now)
    }

    const addGoal = (name: string, target: number, due: string | null) => {
      const accId = Number(addAccount.run(name, 'savings', 'family', 0, now).lastInsertRowid)
      db.prepare('INSERT INTO goals (name, target, due_date, account_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(name, target, due, accId, giulia, now)
      return accId
    }
    const holiday = addGoal('Vacanze in Sardegna', 250000, `${y + 1}-07-15`)
    const sofa = addGoal('Divano nuovo', 120000, null)
    for (const [uid, amount, goal] of [
      [marco, 40000, holiday], [giulia, 30000, holiday], [luca, 10000, holiday], [sara, 2000, holiday],
      [giulia, 25000, sofa], [marco, 20000, sofa],
    ] as const) {
      addTx.run(randomUUID(), acc0(uid), uid, 'transfer', amount, null, soon(-10 - Math.floor(rand() * 40)), null, goal, now, now)
    }

    const addReq = db.prepare(
      `INSERT INTO money_requests (from_user, to_user, amount, reason, to_account_id, status, created_at, answered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    addReq.run(sara, giulia, 2500, 'Gita di classe', acc0(sara), 'pending', now, null)
    addReq.run(luca, marco, 6000, 'Libri università', acc0(luca), 'pending', now, null)
    addReq.run(sara, marco, 1500, 'Regalo per Giulia', acc0(sara), 'approved', now, now)

    // pianificazione personale di Marco e Giulia
    const addBudget = db.prepare('INSERT INTO budgets (user_id, category_id, amount) VALUES (?, ?, ?)')
    for (const [cat, amount] of [['Spesa', 45000], ['Carburante', 18000], ['Fuori casa', 12000], ['Bollette', 20000]] as const) {
      addBudget.run(marco, catOf(marco, cat), amount)
    }
    addBudget.run(giulia, catOf(giulia, 'Spesa'), 40000)
    addBudget.run(giulia, catOf(giulia, 'Shopping'), 15000)

    const laptop = Number(addAccount.run('Portatile nuovo', 'savings', 'personal', 0, now).lastInsertRowid)
    addOwner.run(laptop, marco)
    db.prepare(`INSERT INTO goals (name, target, due_date, account_id, created_by, created_at, scope) VALUES (?, ?, ?, ?, ?, ?, 'personal')`)
      .run('Portatile nuovo', 160000, addMonths(today, 4, 1), laptop, marco, now)
    for (const [amount, ago] of [[30000, 45], [20000, 20]] as const) {
      addTx.run(randomUUID(), acc0(marco), marco, 'transfer', amount, null, soon(-ago), 'Portatile nuovo', laptop, now, now)
    }

    const addAsset = db.prepare('INSERT INTO assets (user_id, name, kind, created_at) VALUES (?, ?, ?, ?)')
    const addValue = db.prepare('INSERT INTO asset_values (asset_id, date, value) VALUES (?, ?, ?)')
    const value = (assetId: number | bigint, entries: [number, number][]) => {
      for (const [monthsAgo, amount] of entries) addValue.run(assetId, addMonths(today, -monthsAgo, 1), amount)
    }
    value(addAsset.run(marco, 'Appartamento', 'property', now).lastInsertRowid, [[11, 19000000], [6, 19500000], [1, 19800000]])
    value(addAsset.run(marco, 'Mutuo', 'mortgage', now).lastInsertRowid, [[11, 11600000], [8, 11450000], [5, 11200000], [3, 11050000], [1, 10900000]])
    value(addAsset.run(marco, 'ETF azionario', 'investment', now).lastInsertRowid, [[11, 950000], [8, 1100000], [5, 1200000], [3, 1290000], [1, 1350000]])
    value(addAsset.run(giulia, 'Fondo pensione', 'investment', now).lastInsertRowid, [[10, 780000], [4, 850000], [0, 910000]])
    db.prepare('UPDATE users SET share_mode = ? WHERE id = ?').run('total', marco)
    db.prepare('UPDATE users SET share_mode = ? WHERE id = ?').run('detail', giulia)

    const addPayment = db.prepare(
      `INSERT INTO personal_payments (user_id, name, amount, due_date, recurrence, anchor_day, booking_mode, account_id, category_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'on_payment', ?, ?, ?, ?)`,
    )
    const addOccurrence = db.prepare(
      `INSERT INTO personal_payment_occurrences (payment_id, due_date, amount, status, created_at) VALUES (?, ?, ?, 'pending', ?)`,
    )
    for (const [uid, name, amount, due, rec] of [
      [marco, 'Rata università Luca', 85000, soon(9), 'quarterly'],
      [marco, 'Assicurazione moto', 23000, soon(32), 'annual'],
      [giulia, 'Corso di inglese', 18000, soon(3), 'none'],
    ] as const) {
      const id = addPayment.run(uid, name, amount, due, rec, Number(due.slice(8, 10)), acc0(uid), null, now, now).lastInsertRowid
      addOccurrence.run(id, due, amount, now)
    }

    const addWish = (uid: number, name: string, priority: string, status = 'active', due: string | null = null, note: string | null = null) =>
      Number(
        db
          .prepare(
            `INSERT INTO wishes (user_id, name, note, priority, due_date, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(uid, name, note, priority, due, status, now, now).lastInsertRowid,
      )

    const watch = addWish(marco, 'Orologio da corsa', 'high', 'active', addMonths(today, 5, 1), 'Per la maratona di primavera')
    const watchPart = addPart(db, watch)
    const cheaper = addOption(db, watchPart, { title: 'Forerunner 265', shop: 'Negozio di sport', price: 44999, pros: 'Leggero, batteria lunga', cons: 'Senza mappe' })
    updateOption(db, findOption(db, watch, cheaper)!, { price: 38900, targetPrice: 35000 })
    addOption(db, watchPart, { title: 'Forerunner 570', shop: 'Negozio di sport', price: 54999, shipping: 590, pros: 'Schermo più luminoso', cons: 'Costa molto di più' })

    const bike = addWish(marco, 'Bici da cronometro', 'low')
    for (const [part, options] of [
      ['Telaio', [{ title: 'Telaio in carbonio', price: 145000, shipping: 4500 }, { title: 'Telaio usato', price: 80000, cons: 'Senza garanzia' }]],
      ['Gruppo', [{ title: 'Gruppo elettronico', price: 99000, duties: 6000, originalAmount: 105000, originalCurrency: 'USD' }]],
      ['Ruote', []],
    ] as const) {
      const id = addPart(db, bike, part)
      for (const o of options) addOption(db, id, o)
    }
    const computer = addWish(marco, 'Portatile nuovo', 'medium', 'active', addMonths(today, 4, 1))
    addOption(db, addPart(db, computer), { title: 'Portatile 14 pollici', price: 154900 })
    db.prepare('UPDATE wishes SET goal_id = (SELECT id FROM goals WHERE account_id = ?) WHERE id = ?').run(laptop, computer)
    db.prepare('INSERT INTO wish_settings (user_id, reserve, monthly, pause_over) VALUES (?, ?, ?, ?)').run(marco, 100000, 30000, 50000)
    addOption(db, addPart(db, addWish(marco, 'Drone', 'low', 'dropped')), { title: 'Drone', price: 79900 })
    const amp = addWish(marco, 'Amplificatore', 'low', 'paused')
    addOption(db, addPart(db, amp), { title: 'Amplificatore', price: 64900 })
    db.prepare('UPDATE wishes SET pause_until = ? WHERE id = ?').run(addDays(today, 9), amp)
    const coffee = addWish(giulia, 'Macchina per il caffè', 'medium')
    addOption(db, addPart(db, coffee), { title: 'Macchina per il caffè', price: 32900 })
    const headphones = addWish(luca, 'Cuffie', 'high')
    addOption(db, addPart(db, headphones), { title: 'Cuffie', price: 27900, shipping: 490 })
    const skates = addWish(sara, 'Pattini', 'high')
    addOption(db, addPart(db, skates), { title: 'Pattini', price: 8900 })
    for (const id of [watch, coffee, headphones, skates]) db.prepare(`UPDATE wishes SET visibility = 'family' WHERE id = ?`).run(id)
    const reserve = db.prepare('INSERT INTO wish_reservations (wish_id, owner_id, user_id, wish_name, created_at) VALUES (?, ?, ?, ?, ?)')
    reserve.run(coffee, giulia, marco, 'Macchina per il caffè', now)
    reserve.run(watch, marco, giulia, 'Orologio da corsa', now)
  })
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.env.HM_DATA_DIR ?? './data-demo'
  mkdirSync(dir, { recursive: true })
  const db = openDb(join(dir, 'hearthmint.db'))
  seedDemo(db)
    .then(() => {
      if (process.env.HM_DEMO_LOCALE === 'en') translateDemo(db)
    })
    .then(() => console.log(`demo family ready in ${dir}. users: marco, giulia, luca, sara · password: ${DEMO_PASSWORD}`))
    .catch((err) => {
      console.error(err.message)
      process.exit(1)
    })
}
