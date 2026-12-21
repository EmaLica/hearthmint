import { describe, expect, it } from 'vitest'
import { addDays, isWebLink, planTimeline } from '../src/index.ts'

describe('wish planner', () => {
  const today = '2026-12-25'
  const months = (monthly: number, ...missing: number[]) =>
    planTimeline(missing.map((m) => ({ missing: m })), monthly, today).map((p) => p.month)

  it('fills one wish after the other and carries over what is left', () => {
    expect(months(10000, 15000, 5000, 10000)).toEqual(['2027-02', '2027-02', '2027-03'])
  })

  it('is already there when nothing is missing', () => {
    expect(months(10000, 0, 5000)).toEqual(['2026-12', '2027-01'])
  })

  it('has no date without a monthly amount or in a too distant future', () => {
    expect(months(0, 0, 5000)).toEqual(['2026-12', null])
    expect(months(1, 1000)).toEqual([null])
  })
})

describe('links and days', () => {
  it('only takes plain web links', () => {
    expect(isWebLink('https://shop.test/a?b=1')).toBe(true)
    for (const v of ['javascript:alert(1)', 'https:shop.test', '//shop.test', 'https://a:b@shop.test', 'ftp://shop.test']) {
      expect(isWebLink(v)).toBe(false)
    }
  })

  it('adds days across months', () => {
    expect(addDays('2026-12-25', 30)).toBe('2027-01-24')
  })
})
