import type { DB } from '../db/index.ts'

export const MAX_STORED_IMAGE = 1024 * 1024

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to))

export function imageType(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b[0] === 0x89 && ascii(b, 1, 8) === 'PNG\r\n\x1a\n') return 'image/png'
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp'
  return null
}

export function saveImage(db: DB, optionId: number, mime: string, data: Uint8Array) {
  db.prepare(
    `INSERT INTO wish_images (option_id, mime, data, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (option_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at`,
  ).run(optionId, mime, data, new Date().toISOString())
}

export function readImage(db: DB, optionId: number) {
  return db
    .prepare('SELECT mime, data, updated_at AS updatedAt FROM wish_images WHERE option_id = ?')
    .get(optionId) as { mime: string; data: Uint8Array<ArrayBuffer>; updatedAt: string } | undefined
}
