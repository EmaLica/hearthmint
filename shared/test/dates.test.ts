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

import { addMonths } from '../src/dates.ts'

describe('addMonths', () => {
  it('clamps to the end of short months and comes back', () => {
    expect(addMonths('2026-01-31', 1, 31)).toBe('2026-02-28')
    expect(addMonths('2026-02-28', 1, 31)).toBe('2026-03-31')
    expect(addMonths('2028-02-29', 12, 29)).toBe('2029-02-28')
    expect(addMonths('2026-11-15', 3, 15)).toBe('2027-02-15')
  })
})

import { isRealDate } from '../src/dates.ts'

describe('isRealDate', () => {
  it('accepts real days, leap day included', () => {
    expect(isRealDate('2026-11-30')).toBe(true)
    expect(isRealDate('2028-02-29')).toBe(true)
  })

  it('rejects days that do not exist', () => {
    expect(isRealDate('2026-02-31')).toBe(false)
    expect(isRealDate('2027-02-29')).toBe(false)
    expect(isRealDate('2026-04-31')).toBe(false)
    expect(isRealDate('2026-13-01')).toBe(false)
    expect(isRealDate('26-11-01')).toBe(false)
  })
})
