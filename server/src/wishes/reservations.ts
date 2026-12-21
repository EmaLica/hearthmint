import type { DB } from '../db/index.ts'
import type { Pusher } from '../push/service.ts'
import type { WishRow } from './queries.ts'

export type CloseReason = 'bought' | 'dropped' | 'private' | 'deleted'
export type Reservation = { userId: number; ownerId: number; wishName: string; reason: CloseReason }

export function openReservation(db: DB, wishId: number) {
  return db
    .prepare(
      `SELECT u.id, u.name, u.color FROM wish_reservations r JOIN users u ON u.id = r.user_id
       WHERE r.wish_id = ? AND r.closed_at IS NULL`,
    )
    .get(wishId) as { id: number; name: string; color: string } | undefined
}

// il nome si salva com'era: se il desiderio torna privato chi l'aveva prenotato non deve vedere altro
export function closeReservation(db: DB, wish: WishRow, reason: CloseReason): Reservation | undefined {
  const taker = openReservation(db, wish.id)
  if (!taker) return undefined
  db.prepare(
    `UPDATE wish_reservations SET closed_at = ?, closed_reason = ?, wish_name = ? WHERE wish_id = ? AND closed_at IS NULL`,
  ).run(new Date().toISOString(), reason, wish.name, wish.id)
  return { userId: taker.id, ownerId: wish.userId, wishName: wish.name, reason }
}

const texts = {
  it: {
    bought: ['{owner} ha già comprato {wish}', 'Non serve più il regalo a cui pensavi.'],
    dropped: ['{owner} ha lasciato perdere {wish}', 'Forse conviene pensare a un altro regalo.'],
    private: ['{owner} ha tolto {wish} dai desideri condivisi', 'Forse conviene pensare a un altro regalo.'],
    deleted: ['{owner} ha eliminato {wish}', 'Forse conviene pensare a un altro regalo.'],
    part: ['{owner} ha comprato una parte di {wish}', 'Controlla cosa manca prima di fare il regalo.'],
  },
  en: {
    bought: ['{owner} already bought {wish}', 'The gift you had in mind is no longer needed.'],
    dropped: ['{owner} gave up on {wish}', 'You may want to think of another gift.'],
    private: ['{owner} no longer shares {wish}', 'You may want to think of another gift.'],
    deleted: ['{owner} deleted {wish}', 'You may want to think of another gift.'],
    part: ['{owner} bought part of {wish}', 'Check what is left before getting the gift.'],
  },
} as const

function notify(db: DB, pusher: Pusher, userId: number, ownerId: number, wishName: string, kind: CloseReason | 'part') {
  const find = db.prepare('SELECT name, locale FROM users WHERE id = ?')
  const reader = find.get(userId) as { locale: 'it' | 'en' }
  const owner = find.get(ownerId) as { name: string }
  const [title, body] = texts[reader.locale === 'en' ? 'en' : 'it'][kind]
  void pusher.notifyUser(userId, {
    title: title.replace('{owner}', () => owner.name).replace('{wish}', () => wishName),
    body,
    url: '/home/wishes',
  })
}

export function notifyReservation(db: DB, pusher: Pusher, r: Reservation | undefined) {
  if (r) notify(db, pusher, r.userId, r.ownerId, r.wishName, r.reason)
}

export function notifyPartBought(db: DB, pusher: Pusher, wish: WishRow) {
  const taker = openReservation(db, wish.id)
  if (taker) notify(db, pusher, taker.id, wish.userId, wish.name, 'part')
}
