import { todayLocal } from '@hearthmint/shared'
import type { Key } from '../../lib/i18n/index.ts'

export function daysUntil(date: string, today = todayLocal()) {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number]
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000)
}

export function dueLabel(days: number): [Key, Record<string, number>?] {
  if (days < 0) return ['deadline.late', { n: -days }]
  if (days === 0) return ['deadline.today']
  if (days === 1) return ['deadline.tomorrow']
  return ['deadline.in', { n: days }]
}

export const kindIcon: Record<string, string> = {
  car: 'car',
  home: 'home',
  tax: 'book',
  insurance: 'heart',
  health: 'heart',
  other: 'dot',
}
