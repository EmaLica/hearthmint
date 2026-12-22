import { isWebLink, parseAmount, parseBalance, type Locale } from '@hearthmint/shared'
import type { Key } from '../../lib/i18n/index.ts'
import type { WishOption } from '../../lib/queries.ts'

export type OptionDraft = {
  title: string
  url: string
  shop: string
  price: string
  targetPrice: string
  shipping: string
  duties: string
  otherCosts: string
  originalAmount: string
  originalCurrency: string
  pros: string
  cons: string
  // undefined: come prima, null: da togliere
  image?: Blob | null
}

export const cents = (n: number | null) => (n ? (n / 100).toFixed(2).replace('.', ',') : '')

export function draftOf(o?: WishOption): OptionDraft {
  return {
    title: o?.title ?? '',
    url: o?.url ?? '',
    shop: o?.shop ?? '',
    price: cents(o?.price ?? null),
    targetPrice: cents(o?.targetPrice ?? null),
    shipping: cents(o?.shipping ?? null),
    duties: cents(o?.duties ?? null),
    otherCosts: cents(o?.otherCosts ?? null),
    originalAmount: cents(o?.originalAmount ?? null),
    originalCurrency: o?.originalCurrency ?? '',
    pros: o?.pros ?? '',
    cons: o?.cons ?? '',
  }
}

export function readDraft(d: OptionDraft, locale: Locale) {
  const url = d.url.trim()
  if (url && !isWebLink(url)) return { error: 'wish.badLink' as Key }
  const price = d.price.trim() ? parseAmount(d.price, locale) : null
  const targetPrice = d.targetPrice.trim() ? parseAmount(d.targetPrice, locale) : null
  const originalAmount = d.originalAmount.trim() ? parseAmount(d.originalAmount, locale) : null
  const extras = [d.shipping, d.duties, d.otherCosts].map((v) => (v.trim() ? parseBalance(v, locale) : 0))
  const unread = [[d.price, price], [d.targetPrice, targetPrice], [d.originalAmount, originalAmount]].some(([raw, n]) => (raw as string).trim() && !n)
  if (unread || extras.some((v) => v === null || v < 0)) {
    return { error: 'errors.amount' as Key }
  }
  const currency = d.originalCurrency.trim().toUpperCase()
  if (currency && !/^[A-Z]{3}$/.test(currency)) return { error: 'wish.currencyHint' as Key }
  return {
    input: {
      title: d.title.trim(),
      url: url || null,
      shop: d.shop.trim() || null,
      price,
      targetPrice,
      shipping: extras[0]!,
      duties: extras[1]!,
      otherCosts: extras[2]!,
      originalAmount,
      originalCurrency: currency || null,
      pros: d.pros.trim() || null,
      cons: d.cons.trim() || null,
    },
  }
}
