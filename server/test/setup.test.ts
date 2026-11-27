import { describe, expect, it } from 'vitest'
import { client, cookieFrom, emaLogin, freshApp, household } from './helpers.ts'

describe('first-run setup', () => {
  it('needs the one-time token', async () => {
    const { app } = freshApp()
    const anon = client(app)
    expect((await anon.post('/api/setup', { household, admin: emaLogin })).status).toBe(403)
    expect((await anon.post('/api/setup', { token: 'nope', household, admin: emaLogin })).status).toBe(
      403,
    )
  })

  it('creates the admin once', async () => {
    const { app, token } = freshApp()
    const anon = client(app)
    expect(await (await anon.get('/api/setup/status')).json()).toEqual({ needsSetup: true })

    const res = await anon.post('/api/setup', { token, household, admin: emaLogin })
    expect(res.status).toBe(201)
    const body = (await res.json()) as { user: { role: string }; recoveryCode: string }
    expect(body.user.role).toBe('admin')
    expect(body.recoveryCode).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/)
    expect(cookieFrom(res)).toMatch(/^hm_session=/)

    expect(await (await anon.get('/api/setup/status')).json()).toEqual({ needsSetup: false })
    expect((await anon.post('/api/setup', { token, household, admin: emaLogin })).status).toBe(409)
  })

  it('seeds default categories in the chosen language', async () => {
    const { app, token } = freshApp()
    const res = await client(app).post('/api/setup', { token, household, admin: emaLogin })
    const asEma = client(app, cookieFrom(res))
    const cats = (await (await asEma.get('/api/categories')).json()) as { name: string }[]
    expect(cats.map((c) => c.name)).toContain('Spesa')
  })
})
