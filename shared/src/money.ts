export type Locale = 'it' | 'en'

const intlLocale: Record<Locale, string> = { it: 'it-IT', en: 'en-GB' }

function groupedInt(s: string, sep: string): string | null {
  const groups = s.split(sep)
  const [first, ...rest] = groups
  if (!first || !/^\d{1,3}$/.test(first) || (first === '0' && rest.length)) return null
  if (rest.some((g) => !/^\d{3}$/.test(g))) return null
  return groups.join('')
}

// Accetta sia "1.234,56" che "1,234.56": l'ultimo separatore con 1-2 cifre dopo è il decimale.
export function parseAmount(input: string, _locale: Locale): number | null {
  const s = input.trim().replace(/\s/g, '')
  if (!/^[\d.,]+$/.test(s)) return null

  let intPart = s
  let decPart = ''
  const lastSep = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))

  if (lastSep !== -1) {
    const sep = s[lastSep]!
    const after = s.slice(lastSep + 1)
    const other = sep === '.' ? ',' : '.'
    const isDecimal = after.length >= 1 && after.length <= 2
    if (isDecimal) {
      intPart = s.slice(0, lastSep)
      decPart = after
      if (intPart.includes(sep)) return null
      if (intPart.includes(other)) {
        const g = groupedInt(intPart, other)
        if (g === null) return null
        intPart = g
      }
    } else {
      if (s.includes(other)) return null
      const g = groupedInt(s, sep)
      if (g === null) return null
      intPart = g
    }
  }

  if (!/^\d+$/.test(intPart) || !/^\d{0,2}$/.test(decPart)) return null
  const cents = Number(intPart) * 100 + Number(decPart.padEnd(2, '0'))
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null
}

export function formatMoney(
  cents: number,
  currency: string,
  locale: Locale,
  opts: { sign?: boolean } = {},
): string {
  return new Intl.NumberFormat(intlLocale[locale], {
    style: 'currency',
    currency,
    useGrouping: 'always',
    signDisplay: opts.sign ? 'exceptZero' : 'auto',
  }).format(cents / 100)
}
