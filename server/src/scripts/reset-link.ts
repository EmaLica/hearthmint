import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { openDb } from '../db/index.ts'
import { record } from '../security/events.ts'
import { createReset } from '../security/resets.ts'

// per chi è rimasto fuori e non ha un altro admin a cui chiedere
const file = join(process.env.HM_DATA_DIR ?? './data', 'hearthmint.db')
const username = process.argv[2]?.trim().toLowerCase()

if (!username || !existsSync(file)) {
  console.error(username ? `${file} not found` : 'usage: reset-link.js <username>')
  process.exit(1)
}
const db = openDb(file)
const user = db.prepare('SELECT id FROM users WHERE username = ?').get(username) as { id: number } | undefined
if (!user) {
  console.error(`no user called ${username}`)
  process.exit(1)
}
const { url } = createReset(db, user.id)
record(db, user.id, 'reset_link')
console.log(`Open this on your Hearthmint address within 24 hours:\n\n    ${url}\n`)
