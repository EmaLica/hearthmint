import { todayLocal } from '@hearthmint/shared'

export function daysToDue(date: string) {
  return Math.round((new Date(`${date}T00:00:00`).getTime() - new Date(`${todayLocal()}T00:00:00`).getTime()) / 86_400_000)
}
