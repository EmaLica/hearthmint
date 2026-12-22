import { z } from 'zod'
import { addMonths } from './dates.ts'
import { isoDate } from './schemas.ts'

export const wishPriorities = ['high', 'medium', 'low'] as const
export const wishStatuses = ['active', 'paused', 'bought', 'dropped'] as const
export const wishVisibilities = ['private', 'family'] as const

export type WishPriority = (typeof wishPriorities)[number]
export type WishStatus = (typeof wishStatuses)[number]
export type WishVisibility = (typeof wishVisibilities)[number]

export function isWebLink(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false
  try {
    const u = new URL(value)
    return !!u.hostname && !u.username && !u.password
  } catch {
    return false
  }
}

const price = z.number().int().positive().max(100_000_000_000)
const extra = z.number().int().min(0).max(100_000_000_000)
const text = (max: number) => z.string().trim().max(max).nullable()

export const wishOptionInput = z.object({
  title: z.string().trim().min(1).max(200),
  url: z.string().trim().max(2000).refine(isWebLink, 'invalid link').nullable().optional(),
  shop: text(80).optional(),
  price: price.nullable().optional(),
  targetPrice: price.nullable().optional(),
  shipping: extra.optional(),
  duties: extra.optional(),
  otherCosts: extra.optional(),
  originalAmount: price.nullable().optional(),
  originalCurrency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
  pros: text(1000).optional(),
  cons: text(1000).optional(),
})

const wishFields = {
  name: z.string().trim().min(1).max(120),
  note: text(1000).optional(),
  priority: z.enum(wishPriorities).optional(),
  dueDate: isoDate.nullable().optional(),
  visibility: z.enum(wishVisibilities).optional(),
}

export const wishInput = z.object({ ...wishFields, option: wishOptionInput.partial({ title: true }).optional() })
export const wishPatch = z
  .object({ ...wishFields, status: z.enum(wishStatuses), pauseUntil: isoDate.nullable(), autoCheck: z.boolean() })
  .partial()
export const wishPartInput = z.object({ name: z.string().trim().min(1).max(80) })
export const wishPartPatch = z.object({ name: z.string().trim().max(80), chosenId: z.number().int().positive().nullable() }).partial()

export type WishInput = z.infer<typeof wishInput>
export type WishPatch = z.infer<typeof wishPatch>
export type WishOptionInput = z.infer<typeof wishOptionInput>

export const wishSettingsInput = z.object({ reserve: extra, pauseOver: price.nullable() }).partial()
export const wishPlanInput = z.object({ monthly: extra, order: z.array(z.number().int().positive()).max(500) })
export const wishPurchaseInput = z.object({
  id: z.uuid(),
  accountId: z.number().int().positive(),
  categoryId: z.number().int().positive().nullable().optional(),
  amount: price,
  date: isoDate,
  partIds: z.array(z.number().int().positive()).min(1).max(100).optional(),
})

// oltre i 50 anni una data non vuol dire niente
const MAX_MONTHS = 600

export function monthAfter(today: string, months: number): string | null {
  return months > MAX_MONTHS ? null : addMonths(today, months, 1).slice(0, 7)
}

// un desiderio alla volta, nell'ordine scelto: ogni mese la quota va a chi viene prima
export function planTimeline<T extends { missing: number }>(items: T[], monthly: number, today: string) {
  let needed = 0
  return items.map((item) => {
    needed += item.missing
    const months = needed === 0 ? 0 : monthly > 0 ? Math.ceil(needed / monthly) : Infinity
    return { item, month: monthAfter(today, months), months }
  })
}

export type WishPurchaseInput = z.infer<typeof wishPurchaseInput>
