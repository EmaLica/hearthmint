import type { WishPriority, WishStatus } from '@hearthmint/shared'
import type { Wish } from '../../lib/queries.ts'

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
