import { describe, expect, it } from 'vitest'
import { openDb } from '../src/db/index.ts'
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

  it('refuses to run on a database with users', async () => {
    const db = openDb(':memory:')
    await seedDemo(db, { today: '2026-11-27' })
    await expect(seedDemo(db, { today: '2026-11-27' })).rejects.toThrow(/not empty/)
  })
})
