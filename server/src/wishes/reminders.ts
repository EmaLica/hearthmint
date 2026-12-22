import { formatMoney, todayLocal, type Locale } from '@hearthmint/shared'
import type { DB } from '../db/index.ts'
import { tx } from '../db/index.ts'
import type { Net } from '../net/safe-fetch.ts'
import type { Pusher } from '../push/service.ts'
import { fetchProduct } from './preview.ts'
import { findOption, findWish, MAX_CHECK_ERRORS, updateOption, wishParts, type WishRow } from './queries.ts'

const localeOf = (db: DB, userId: number) =>
  (db.prepare('SELECT locale FROM users WHERE id = ?').get(userId) as { locale: Locale }).locale

const currencyOf = (db: DB) => (db.prepare('SELECT currency FROM household').get() as { currency: string }).currency

export async function runPauseReminders(db: DB, pusher: Pusher, today = todayLocal()) {
  const wishes = db
    .prepare(
      `SELECT id, user_id AS userId, name, pause_until AS pauseUntil FROM wishes
       WHERE status = 'paused' AND pause_until <= ? ORDER BY id`,
    )
    .all(today) as { id: number; userId: number; name: string; pauseUntil: string }[]
  for (const w of wishes) {
    const key = `wish-pause:${w.id}:${w.pauseUntil}`
    const { changes } = db
      .prepare('INSERT OR IGNORE INTO notifications_sent (key, sent_at) VALUES (?, ?)')
      .run(key, new Date().toISOString())
    if (!changes) continue
    const en = localeOf(db, w.userId) === 'en'
    await pusher.notifyUser(w.userId, {
      title: en ? `${w.name}: do you still want it?` : `${w.name}: lo vuoi ancora?`,
      body: en ? 'The pause is over. Decide calmly.' : 'La pausa è finita. Decidi con calma.',
      url: `/wishes/${w.id}`,
      tag: key,
    })
  }
}

export function notifyPrice(db: DB, pusher: Pusher, wish: WishRow, optionId: number) {
  const option = findOption(db, wish.id, optionId)
  if (!option?.price || !option.targetPrice) return
  const locale = localeOf(db, wish.userId)
  const money = (cents: number) => formatMoney(cents, currencyOf(db), locale)
  const title = locale === 'en' ? `${option.title} is down to ${money(option.price)}` : `${option.title} è sceso a ${money(option.price)}`
  const body = locale === 'en' ? `You were waiting for ${money(option.targetPrice)}.` : `Aspettavi ${money(option.targetPrice)}.`
  void pusher.notifyUser(wish.userId, { title, body, url: `/wishes/${wish.id}`, tag: `wish-price:${option.id}` })
}

// solo le alternative scelte e non ancora comprate
function watched(db: DB, wishId: number) {
  return wishParts(db, wishId)
    .filter((p) => !p.purchaseId && p.chosenId)
    .map((p) => findOption(db, wishId, p.chosenId!))
    .filter((o) => !!o?.url)
    .map((o) => ({ id: o!.id, url: o!.url! }))
}

export async function runPriceChecks(db: DB, pusher: Pusher, net?: Net, today = todayLocal()) {
  const wishes = db
    .prepare(
      `SELECT id FROM wishes WHERE auto_check = 1 AND status IN ('active', 'paused')
         AND (checked_on IS NULL OR checked_on < ?) ORDER BY id`,
    )
    .all(today) as { id: number }[]
  if (!wishes.length) return
  const currency = currencyOf(db)

  for (const { id } of wishes) {
    // segnato prima di partire: un riavvio a metà non ripete le richieste
    db.prepare('UPDATE wishes SET checked_on = ? WHERE id = ?').run(today, id)
    const options = watched(db, id)
    if (!options.length) continue
    let found = false

    for (const { id: optionId, url } of options) {
      const product = await fetchProduct(url, net).catch(() => null)
      if (!product?.price || (product.currency && product.currency !== currency)) continue
      found = true
      // nel frattempo il desiderio può essere cambiato
      const wish = findWish(db, id)
      const option = findOption(db, id, optionId)
      if (!wish?.autoCheck || option?.url !== url) continue
      const { price } = product
      if (tx(db, () => updateOption(db, option, { price }))) notifyPrice(db, pusher, wish, optionId)
    }

    if (found) db.prepare('UPDATE wishes SET check_errors = 0 WHERE id = ?').run(id)
    else {
      db.prepare(
        `UPDATE wishes SET check_errors = check_errors + 1,
           auto_check = CASE WHEN check_errors + 1 >= ? THEN 0 ELSE auto_check END WHERE id = ?`,
      ).run(MAX_CHECK_ERRORS, id)
    }
  }
}
