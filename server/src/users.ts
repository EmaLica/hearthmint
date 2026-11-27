import type { DB } from './db/index.ts'
import { hashPassword, hashRecoveryCode, recoveryCode } from './auth/crypto.ts'
import { userColumns, type User } from './auth/sessions.ts'
import { seedDefaultCategories } from './categories/defaults.ts'
import { z } from 'zod'

export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,32}$/)
export const password = z.string().min(10).max(200)

const palette = ['#7c9cff', '#e0a35b', '#6cc59a', '#d77a8f', '#a68bd6', '#5fb8c2', '#c9b458', '#e08a6a']

export class UsernameTaken extends Error {}

export async function createUser(
  db: DB,
  input: { name: string; username: string; password: string; role: 'admin' | 'member'; locale: 'it' | 'en' },
): Promise<{ user: User; recoveryCode: string }> {
  const passwordHash = await hashPassword(input.password)
  const code = recoveryCode()
  const { n } = db.prepare('SELECT count(*) AS n FROM users').get() as { n: number }

  db.exec('BEGIN')
  try {
    const exists = db.prepare('SELECT 1 FROM users WHERE username = ?').get(input.username)
    if (exists) throw new UsernameTaken()
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO users (name, username, password_hash, recovery_hash, role, locale, color, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.name,
        input.username,
        passwordHash,
        hashRecoveryCode(code),
        input.role,
        input.locale,
        palette[n % palette.length]!,
        new Date().toISOString(),
      )
    seedDefaultCategories(db, Number(lastInsertRowid), input.locale)
    db.exec('COMMIT')
    return { user: getUser(db, Number(lastInsertRowid))!, recoveryCode: code }
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

export function getUser(db: DB, id: number): User | undefined {
  return db.prepare(`SELECT ${userColumns} FROM users u WHERE u.id = ?`).get(id) as User | undefined
}
