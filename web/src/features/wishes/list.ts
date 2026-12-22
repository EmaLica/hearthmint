import { isWebLink, type WishPriority, type WishStatus } from '@hearthmint/shared'
import type { Wish } from '../../lib/queries.ts'
import { progressOf } from './WishCard.tsx'

export type SortKey = 'priority' | 'price' | 'date'
export type Filters = { status: WishStatus | 'all'; priority: WishPriority | 'all'; sort: SortKey }

const rank: Record<WishPriority, number> = { high: 0, medium: 1, low: 2 }

// chi non ha prezzo o data va in fondo
export function arrange(wishes: Wish[], { status, priority, sort }: Filters) {
  const compare = {
    priority: (a: Wish, b: Wish) => rank[a.priority] - rank[b.priority],
    price: (a: Wish, b: Wish) => (a.total ?? Infinity) - (b.total ?? Infinity) || 0,
    date: (a: Wish, b: Wish) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
  }[sort]
  return wishes
    .filter((w) => (status === 'all' || w.status === status) && (priority === 'all' || w.priority === priority))
    .sort((a, b) => compare(a, b) || b.id - a.id)
}

export const notSpent = (wishes: Wish[]) => wishes.reduce((sum, w) => sum + (w.status === 'dropped' ? (w.remaining ?? 0) : 0), 0)

// da "Condividi" di Android: molte app mettono il link in fondo al testo
export function sharedLink(params: URLSearchParams) {
  const text = params.get('text') ?? ''
  const found = [params.get('url') ?? '', ...text.split(/\s+/)].find(isWebLink)
  const title = (params.get('title') || text.replace(found ?? '', '')).trim().slice(0, 120)
  return found || title ? { link: found ?? '', title } : null
}

// quello a cui manca meno, in proporzione e poi in cifra
export function nearest(wishes: Wish[]) {
  return wishes
    .filter((w) => w.status === 'active' && w.missing !== null)
    .sort((a, b) => progressOf(b) - progressOf(a) || a.missing! - b.missing!)[0]
}
