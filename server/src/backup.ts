import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { chmodSync, createReadStream, createWriteStream, openSync, closeSync, readdirSync, readSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'

// file cifrato: firma, sale, iv, dati compressi, sigillo GCM
const MAGIC = Buffer.from('HMBK1')
const SALT = 16
const IV = 12
const TAG = 16
const HEAD = MAGIC.length + SALT + IV

const keyFrom = (passphrase: string, salt: Buffer) => scryptSync(passphrase, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })

export class BadBackup extends Error {}

export async function encryptFile(from: string, to: string, passphrase: string) {
  const salt = randomBytes(SALT)
  const iv = randomBytes(IV)
  const head = Buffer.concat([MAGIC, salt, iv])
  const cipher = createCipheriv('aes-256-gcm', keyFrom(passphrase, salt), iv).setAAD(head)
  await pipeline(createReadStream(from), createGzip(), cipher, async function* (source) {
    yield head
    yield* source
    yield cipher.getAuthTag()
  }, createWriteStream(to, { mode: 0o600 }))
}

export async function decryptFile(from: string, to: string, passphrase: string) {
  const size = statSync(from).size
  if (size <= HEAD + TAG) throw new BadBackup('not a backup')
  const head = Buffer.alloc(HEAD)
  const tag = Buffer.alloc(TAG)
  const fd = openSync(from, 'r')
  readSync(fd, head, 0, HEAD, 0)
  readSync(fd, tag, 0, TAG, size - TAG)
  closeSync(fd)
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new BadBackup('not a backup')
  const salt = head.subarray(MAGIC.length, MAGIC.length + SALT)
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(passphrase, salt), head.subarray(MAGIC.length + SALT))
    .setAAD(head)
    .setAuthTag(tag)
  const part = `${to}.part`
  try {
    // il nome definitivo arriva solo dopo aver controllato il sigillo
    await pipeline(createReadStream(from, { start: HEAD, end: size - TAG - 1 }), decipher, createGunzip(), createWriteStream(part, { mode: 0o600 }))
    renameSync(part, to)
  } catch {
    rmSync(part, { force: true })
    throw new BadBackup('wrong passphrase or damaged file')
  }
}

type Options = { dbFile: string; dir: string; passphrase?: string | undefined; keep?: number; day?: string }

export async function backup({ dbFile, dir, passphrase, keep = 14, day = new Date().toISOString().slice(0, 10) }: Options) {
  const plain = join(dir, `.hearthmint-${day}.tmp`)
  const target = join(dir, `hearthmint-${day}.db${passphrase ? '.enc' : ''}`)
  const partial = `${plain}.enc`
  rmSync(plain, { force: true })
  try {
    const db = new DatabaseSync(dbFile, { readOnly: true })
    try {
      db.prepare('VACUUM INTO ?').run(plain)
    } finally {
      db.close()
    }
    chmodSync(plain, 0o600)
    if (passphrase) await encryptFile(plain, partial, passphrase)
    renameSync(passphrase ? partial : plain, target)
  } finally {
    rmSync(plain, { force: true })
    rmSync(partial, { force: true })
  }

  // le copie fatte a mano, con un altro nome, non si toccano
  const old = readdirSync(dir).filter((f) => /^hearthmint-\d{4}-\d\d-\d\d\.db(\.enc)?$/.test(f)).sort()
  for (const f of old.slice(0, -keep)) rmSync(join(dir, f))
  return target
}
