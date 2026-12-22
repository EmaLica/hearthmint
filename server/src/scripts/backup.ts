import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { backup, decryptFile } from '../backup.ts'

process.umask(0o077)

const dataDir = process.env.HM_DATA_DIR ?? './data'
const dir = process.env.HM_BACKUP_DIR ?? './backups'
const file = process.env.HM_BACKUP_PASSPHRASE_FILE
const passphrase = file ? readFileSync(file, 'utf8').trim() : process.env.HM_BACKUP_PASSPHRASE
if (file && !passphrase) throw new Error(`${file} is empty`)

const [command, from, to] = process.argv.slice(2)
try {
  if (command === 'restore') {
    if (!from || !to) throw new Error('usage: backup.js restore <file.db.enc> <new.db>')
    if (!passphrase) throw new Error('set HM_BACKUP_PASSPHRASE_FILE or HM_BACKUP_PASSPHRASE')
    if (existsSync(to)) throw new Error(`${to} already exists`)
    await decryptFile(from, to, passphrase)
    console.log(`restored to ${to}`)
  } else {
    mkdirSync(dir, { recursive: true })
    console.log(`saved ${await backup({ dbFile: join(dataDir, 'hearthmint.db'), dir, passphrase })}`)
  }
} catch (err) {
  console.error((err as Error).message)
  process.exitCode = 1
}
