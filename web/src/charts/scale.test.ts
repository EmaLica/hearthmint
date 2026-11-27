import { describe, expect, it } from 'vitest'
import { linearScale, niceTicks } from './scale.ts'

describe('scale', () => {
  it('maps linearly', () => {
    expect(linearScale([0, 10], [0, 100])(5)).toBe(50)
  })

  it('handles a flat domain', () => {
    const s = linearScale([5, 5], [0, 100])
    expect(Number.isFinite(s(5))).toBe(true)
  })

  it('picks round ticks', () => {
    expect(niceTicks(0, 1234, 4)).toEqual([0, 500, 1000, 1500])
    expect(niceTicks(0, 0, 4)).toEqual([0])
  })
})
