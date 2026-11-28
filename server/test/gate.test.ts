import { describe, expect, it } from 'vitest'
import { Gate, GateFull } from '../src/auth/gate.ts'

describe('gate', () => {
  it('runs at most n at once and rejects when the queue is full', async () => {
    const gate = new Gate(2, 1)
    let running = 0
    let peak = 0
    const job = () =>
      gate.run(async () => {
        running++
        peak = Math.max(peak, running)
        await new Promise((r) => setTimeout(r, 20))
        running--
      })
    const results = await Promise.allSettled([job(), job(), job(), job()])
    expect(peak).toBe(2)
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1)
    expect((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toBeInstanceOf(GateFull)
  })
})
