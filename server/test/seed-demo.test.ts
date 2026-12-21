import { describe, expect, it } from 'vitest'
import { openDb } from '../src/db/index.ts'
import { translateDemo } from '../src/scripts/seed-demo-en.ts'
import { seedDemo } from '../src/scripts/seed-demo.ts'

describe('demo seed', () => {
  it('creates a believable family', async () => {
    const db = openDb(':memory:')
    await seedDemo(db, { today: '2026-11-27' })
    const users = db.prepare('SELECT id FROM users').all() as { id: number }[]
    expect(users).toHaveLength(4)
    for (const u of users) {
      const { n } = db.prepare('SELECT count(*) AS n FROM account_owners WHERE user_id = ?').get(u.id) as { n: number }
      expect(n).toBeGreaterThanOrEqual(2)
    }
    const { n } = db.prepare('SELECT count(*) AS n FROM transactions').get() as { n: number }
    expect(n).toBeGreaterThanOrEqual(150)
    const { bad } = db.prepare('SELECT count(*) AS bad FROM transactions WHERE amount <= 0').get() as { bad: number }
    expect(bad).toBe(0)
    const { future } = db
      .prepare(`SELECT count(*) AS future FROM transactions WHERE date > '2026-11-27'`)
      .get() as { future: number }
    expect(future).toBe(0)
  })

  it('includes budgets, a personal goal, assets and planned payments', async () => {
    const db = openDb(':memory:')
    await seedDemo(db, { today: '2026-11-27' })
    const count = (table: string, where = '1') =>
      (db.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n
    expect(count('budgets')).toBeGreaterThanOrEqual(4)
    expect(count('goals', "scope = 'personal'")).toBe(1)
    expect(count('assets')).toBeGreaterThanOrEqual(3)
    expect(count('personal_payment_occurrences', "status = 'pending'")).toBeGreaterThanOrEqual(3)
    expect(count('wishes')).toBeGreaterThanOrEqual(5)
    expect(count('users', "share_mode != 'none'")).toBe(2)
  })

  it('leaves no Italian wish in the English variant', async () => {
    const db = openDb(':memory:')
    await seedDemo(db, { today: '2026-11-27' })
    const read = () => (db.prepare('SELECT name FROM wishes ORDER BY id').all() as { name: string }[]).map((w) => w.name)
    const before = read()
    translateDemo(db)
    expect(read().filter((name) => before.includes(name))).toEqual(['Drone'])
  })

  it('refuses to run on a database with users', async () => {
    const db = openDb(':memory:')
    await seedDemo(db, { today: '2026-11-27' })
    await expect(seedDemo(db, { today: '2026-11-27' })).rejects.toThrow(/not empty/)
  })
})
