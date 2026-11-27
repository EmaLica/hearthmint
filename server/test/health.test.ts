import { describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { createApp } from '../src/app.ts'

describe('health', () => {
  it('responds ok', async () => {
    const app = createApp({ db: new DatabaseSync(':memory:') })
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })
})
