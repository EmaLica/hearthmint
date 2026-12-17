import { todayLocal } from '@hearthmint/shared'

export type Level = 'ok' | 'warn' | 'over'

export const levelOf = (spent: number, amount: number): Level => (spent > amount ? 'over' : spent >= amount * 0.85 ? 'warn' : 'ok')

// quanto del mese è passato, solo per il mese corrente
export function paceOf(month: string) {
  const today = todayLocal()
  if (month !== today.slice(0, 7)) return null
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  return d / new Date(y, m, 0).getDate()
}
