import { describe, expect, it } from 'vitest'
import { client, emaLogin, family } from './helpers.ts'

describe('sessions', () => {
  it('drops expired sessions when someone signs in', async () => {
    const { app, db } = await family()
    db.prepare(`UPDATE sessions SET expires_at = '2020-01-01T00:00:00.000Z'`).run()
    const before = (db.prepare('SELECT count(*) AS n FROM sessions').get() as { n: number }).n
    expect(before).toBeGreaterThan(0)
    const res = await client(app).post('/api/auth/login', { username: emaLogin.username, password: emaLogin.password })
    expect(res.status).toBe(200)
    expect((db.prepare('SELECT count(*) AS n FROM sessions').get() as { n: number }).n).toBe(1)
  })
})
