import { describe, expect, it } from 'vitest'
import { migrate, openDb } from '../src/db/index.ts'
import { migrations } from '../src/db/migrations.ts'

function seedAccount(db: ReturnType<typeof openDb>) {
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO users (name, username, password_hash, role, locale, theme, color, created_at)
     VALUES ('Ema', 'ema', 'x', 'admin', 'it', 'dark', '#7c9cff', ?)`,
  ).run(now)
  db.prepare(
    `INSERT INTO accounts (name, kind, scope, created_at) VALUES ('Conto', 'checking', 'personal', ?)`,
  ).run(now)
}

describe('db', () => {
  it('migrates once and is idempotent', () => {
    const db = openDb(':memory:')
    migrate(db)
    const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
    expect(row.user_version).toBe(migrations.length)
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'personal_payments'").get()).toBeTruthy()
  })

  it('enforces foreign keys', () => {
    const db = openDb(':memory:')
    seedAccount(db)
    expect(() =>
      db
        .prepare(
          `INSERT INTO transactions (id, account_id, created_by, kind, amount, date, created_at, updated_at)
           VALUES ('a', 999, 1, 'expense', 100, '2026-11-01', '', '')`,
        )
        .run(),
    ).toThrow(/FOREIGN KEY/)
  })

  it('rejects zero amounts', () => {
    const db = openDb(':memory:')
    seedAccount(db)
    expect(() =>
      db
        .prepare(
          `INSERT INTO transactions (id, account_id, created_by, kind, amount, date, created_at, updated_at)
           VALUES ('a', 1, 1, 'expense', 0, '2026-11-01', '', '')`,
        )
        .run(),
    ).toThrow(/CHECK/)
  })
})
