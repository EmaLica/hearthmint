const pad = (n: number) => String(n).padStart(2, '0')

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
