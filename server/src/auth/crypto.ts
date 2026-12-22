import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { Gate } from './gate.ts'

const N = 2 ** 15
const r = 8
const p = 1
const keyLen = 32
const maxmem = 64 * 1024 * 1024

// scrypt usa 32 MB a botta: sull'Orange Pi ne faccio girare pochi alla volta
const gate = new Gate(2, 16)

function derive(password: string, salt: Buffer, n = N, rr = r, pp = p): Promise<Buffer> {
  return gate.run(
    () =>
      new Promise((resolve, reject) => {
        scrypt(password, salt, keyLen, { N: n, r: rr, p: pp, maxmem }, (err, key) =>
          err ? reject(err) : resolve(key),
        )
      }),
  )
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await derive(password, salt)
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64url')}$${key.toString('base64url')}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, n, rr, pp, salt, hash] = stored.split('$')
  if (algo !== 'scrypt' || !salt || !hash) return false
  const expected = Buffer.from(hash, 'base64url')
  const key = await derive(password, Buffer.from(salt, 'base64url'), Number(n), Number(rr), Number(pp))
  return key.length === expected.length && timingSafeEqual(key, expected)
}

// hash per password finta: evita di rispondere più in fretta quando l'utente non esiste
let dummy: string | undefined
export async function burnTime(password: string) {
  dummy ??= await hashPassword('not-a-real-password')
  await verifyPassword(password, dummy)
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('base64url')
}

const crockford = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function recoveryCode(length = 16): string {
  const bytes = randomBytes(length)
  const chars = [...bytes].map((b) => crockford[b % 32]).join('')
  return chars.match(/.{4}/g)!.join('-')
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
}

export function hashRecoveryCode(code: string): string {
  return sha256(normalizeRecoveryCode(code))
}
