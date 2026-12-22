import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const STEP = 30

export function newSecret() {
  return [...randomBytes(32)].map((b) => alphabet[b % 32]).join('')
}

function decode(secret: string) {
  const bits = [...secret].map((ch) => alphabet.indexOf(ch).toString(2).padStart(5, '0')).join('')
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)))
}

export const stepAt = (date: Date) => Math.floor(date.getTime() / 1000 / STEP)

// RFC 6238
export function codeAt(secret: string, step: number) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', decode(secret)).update(counter).digest()
  const n = mac.readUInt32BE(mac[19]! & 15) & 0x7fffffff
  return String(n % 1_000_000).padStart(6, '0')
}

// restituisce l'intervallo del codice, con uno di tolleranza per gli orologi sfasati
export function matchingStep(secret: string, code: string, now = new Date()) {
  if (!/^\d{6}$/.test(code)) return null
  const current = stepAt(now)
  for (const step of [current, current - 1, current + 1]) {
    if (timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code))) return step
  }
  return null
}

export function otpauthUri(secret: string, username: string) {
  return `otpauth://totp/Hearthmint:${username}?secret=${secret}&issuer=Hearthmint`
}
