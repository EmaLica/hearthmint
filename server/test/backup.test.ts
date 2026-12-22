import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backup, BadBackup, decryptFile } from '../src/backup.ts'

let dir: string
let dbFile: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hm-backup-'))
  dbFile = join(dir, 'live.sqlite')
  const db = new DatabaseSync(dbFile)
  db.exec(`CREATE TABLE notes (text TEXT); INSERT INTO notes VALUES ('stipendio di dicembre')`)
  db.close()
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const notes = (file: string) => {
  const db = new DatabaseSync(file, { readOnly: true })
  const rows = db.prepare('SELECT text FROM notes').all()
  db.close()
  return rows
}
const saved = () => readdirSync(dir).filter((f) => f !== 'live.sqlite').sort()

describe('backup', () => {
  it('makes a plain copy, readable only by its owner, and can run twice in a day', async () => {
    await backup({ dbFile, dir, day: '2026-12-01' })
    const file = await backup({ dbFile, dir, day: '2026-12-01' })
    expect(notes(file)).toEqual([{ text: 'stipendio di dicembre' }])
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(saved()).toEqual(['hearthmint-2026-12-01.db'])
  })

  it('encrypts and restores with the passphrase', async () => {
    const file = await backup({ dbFile, dir, day: '2026-12-01', passphrase: 'una frase lunga' })
    expect(saved()).toEqual(['hearthmint-2026-12-01.db.enc'])
    expect(readFileSync(file).includes('stipendio')).toBe(false)
    const back = join(dir, 'back.sqlite')
    await decryptFile(file, back, 'una frase lunga')
    expect(notes(back)).toEqual([{ text: 'stipendio di dicembre' }])
  })

  it('leaves nothing behind when the passphrase is wrong or the file was touched', async () => {
    const file = await backup({ dbFile, dir, day: '2026-12-01', passphrase: 'una frase lunga' })
    const back = join(dir, 'back.sqlite')
    await expect(decryptFile(file, back, 'un’altra frase')).rejects.toThrow(BadBackup)
    const bytes = readFileSync(file)
    bytes[bytes.length - 20]! ^= 1
    writeFileSync(file, bytes)
    await expect(decryptFile(file, back, 'una frase lunga')).rejects.toThrow(BadBackup)
    await expect(decryptFile(dbFile, back, 'una frase lunga')).rejects.toThrow(BadBackup)
    expect(saved()).toEqual(['hearthmint-2026-12-01.db.enc'])
  })

  it('keeps the last ones and never touches copies made by hand', async () => {
    writeFileSync(join(dir, 'hearthmint-2026-11-01-before-update.db'), '')
    for (const day of ['2026-12-01', '2026-12-02', '2026-12-03']) await backup({ dbFile, dir, day, keep: 2 })
    expect(saved()).toEqual(['hearthmint-2026-11-01-before-update.db', 'hearthmint-2026-12-02.db', 'hearthmint-2026-12-03.db'])
  })
})
