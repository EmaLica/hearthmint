type Entry = { count: number; resetAt: number }

export class RateLimiter {
  private hits = new Map<string, Entry>()

  constructor(
    private max: number,
    private windowMs: number,
    private now: () => number = Date.now,
  ) {}

  blocked(key: string): boolean {
    const e = this.hits.get(key)
    if (!e) return false
    if (e.resetAt <= this.now()) {
      this.hits.delete(key)
      return false
    }
    return e.count >= this.max
  }

  fail(key: string) {
    const t = this.now()
    const e = this.hits.get(key)
    if (!e || e.resetAt <= t) this.hits.set(key, { count: 1, resetAt: t + this.windowMs })
    else e.count++
    if (this.hits.size > 10_000) this.prune()
  }

  reset(key: string) {
    this.hits.delete(key)
  }

  private prune() {
    const t = this.now()
    for (const [k, e] of this.hits) if (e.resetAt <= t) this.hits.delete(k)
  }
}
