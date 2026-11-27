import { describe, expect, it } from 'vitest'
import { lastMonths, monthOf, todayLocal } from '../src/dates.ts'

describe('dates', () => {
  it('monthOf', () => {
    expect(monthOf('2026-11-27')).toBe('2026-11')
  })

  it('lastMonths crosses the year', () => {
    expect(lastMonths(3, '2026-01')).toEqual(['2025-11', '2025-12', '2026-01'])
  })

  it('todayLocal uses local time, not utc', () => {
    expect(todayLocal(new Date(2026, 10, 30, 23, 30))).toBe('2026-11-30')
  })
})
