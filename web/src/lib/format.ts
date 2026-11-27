import { formatMoney } from '@hearthmint/shared'
import { useT } from './i18n/index.ts'
import { useMe } from '../app/session.ts'

const intl = { it: 'it-IT', en: 'en-GB' } as const

export function useFormat() {
  const t = useT()
  const me = useMe()
  const currency = me.data?.household.currency ?? 'EUR'
  const loc = intl[t.locale]
  return {
    currency,
    money: (cents: number, opts?: { sign?: boolean }) => formatMoney(cents, currency, t.locale, opts),
    compact: (cents: number) =>
      new Intl.NumberFormat(loc, {
        style: 'currency',
        currency,
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(cents / 100),
    month: (ym: string, style: 'short' | 'long' = 'short') => {
      const [y, m] = ym.split('-').map(Number) as [number, number]
      return new Intl.DateTimeFormat(loc, { month: style, ...(style === 'long' ? { year: 'numeric' } : {}) }).format(
        new Date(y, m - 1, 1),
      )
    },
    day: (date: string) => {
      const [y, m, d] = date.split('-').map(Number) as [number, number, number]
      return new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d))
    },
  }
}
