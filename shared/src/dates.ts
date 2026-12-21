const pad = (n: number) => String(n).padStart(2, '0')

// 2026-02-31 passa la regex ma non esiste
export function isRealDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(y, mo - 1, d)
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d
}

export function monthOf(date: string): string {
  return date.slice(0, 7)
}

export function todayLocal(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function lastMonths(n: number, from: string): string[] {
  const [y, m] = from.split('-').map(Number) as [number, number]
  const out: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1)
    out.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`)
  }
  return out
}

// anchorDay è il giorno originale: dopo un febbraio corto si torna al 31
export function addMonths(date: string, n: number, anchorDay: number): string {
  const [y, m] = date.split('-').map(Number) as [number, number]
  const first = new Date(y, m - 1 + n, 1)
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(Math.min(anchorDay, last))}`
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return todayLocal(new Date(y, m - 1, d + n))
}
