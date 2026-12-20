import { describe, expect, it } from 'vitest'
import { formatMoney, parseAmount, parseBalance } from '../src/money.ts'

const nbsp = (s: string) => s.replace(/ | /g, ' ')

describe('parseAmount', () => {
  it.each([
    ['12,5', 'it', 1250],
    ['12.50', 'it', 1250],
    ['1.234,56', 'it', 123456],
    ['1,234.56', 'en', 123456],
    [' 7 ', 'it', 700],
    ['1.234', 'it', 123400],
    ['1,234', 'en', 123400],
    ['0,99', 'it', 99],
  ] as const)('%s (%s) -> %i', (input, locale, cents) => {
    expect(parseAmount(input, locale)).toBe(cents)
  })

  it('does not read a decimal point as thousands', () => {
    expect(parseAmount('1.234', 'en')).toBeNull()
    expect(parseAmount('1.234.567', 'en')).toBeNull()
    expect(parseAmount('1,234', 'it')).toBeNull()
    expect(parseAmount('1.234,5', 'it')).toBe(123450)
    expect(parseAmount('12.5', 'en')).toBe(1250)
  })

  it.each(['0,005', 'abc', '', '-3', '0', '12,5,6', '1.2.3,4,5'])('rejects %j', (input) => {
    expect(parseAmount(input, 'it')).toBeNull()
  })
})

describe('formatMoney', () => {
  it('formats in italian', () => {
    expect(nbsp(formatMoney(123456, 'EUR', 'it'))).toBe('1.234,56 €')
  })

  it('formats in english', () => {
    expect(formatMoney(123456, 'EUR', 'en')).toBe('€1,234.56')
  })

  it('adds the sign when asked', () => {
    expect(nbsp(formatMoney(500, 'EUR', 'it', { sign: true }))).toBe('+5,00 €')
    expect(nbsp(formatMoney(-500, 'EUR', 'it', { sign: true }))).toBe('-5,00 €')
  })
})

describe('parseBalance', () => {
  it.each([
    ['0', 0],
    ['0,00', 0],
    ['-50', -5000],
    ['-1.234,5', -123450],
    ['−20', -2000],
    ['125,40', 12540],
  ] as const)('%s -> %i', (input, cents) => {
    expect(parseBalance(input, 'it')).toBe(cents)
  })

  it.each(['', 'abc', '--5', '-', '1,2,3'])('rejects %j', (input) => {
    expect(parseBalance(input, 'it')).toBeNull()
  })
})
