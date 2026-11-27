import { describe, expect, it } from 'vitest'
import { client, cookieFrom, emaLogin, family, lucaLogin } from './helpers.ts'

describe('login', () => {
  it('sets a strict http-only session cookie', async () => {
    const { app } = await family()
    const res = await client(app).post('/api/auth/login', {
      username: 'EMA',
      password: emaLogin.password,
    })
    expect(res.status).toBe(200)
    const raw = res.headers.get('set-cookie')!
    expect(raw).toMatch(/hm_session=/)
    expect(raw).toMatch(/HttpOnly/i)
    expect(raw).toMatch(/SameSite=Strict/i)
  })

  it('gives the same error for wrong password and unknown user', async () => {
    const { app } = await family()
    const anon = client(app)
    const a = await anon.post('/api/auth/login', { username: 'ema', password: 'wrong-password' })
    const b = await anon.post('/api/auth/login', { username: 'ghost', password: 'wrong-password' })
    expect(a.status).toBe(401)
    expect(b.status).toBe(401)
    expect(await a.json()).toEqual(await b.json())
  })

  it('rate limits after 5 failures', async () => {
    const { app } = await family()
    const anon = client(app)
    for (let i = 0; i < 5; i++) {
      await anon.post('/api/auth/login', { username: 'ema', password: 'wrong-password' })
    }
    const res = await anon.post('/api/auth/login', { username: 'ema', password: emaLogin.password })
    expect(res.status).toBe(429)
  })

  it('requires a session for me and kills it on logout', async () => {
    const { app, asEma } = await family()
    expect((await client(app).get('/api/auth/me')).status).toBe(401)
    expect((await asEma.get('/api/auth/me')).status).toBe(200)
    await asEma.post('/api/auth/logout')
    expect((await asEma.get('/api/auth/me')).status).toBe(401)
  })

  it('blocks cross-origin writes', async () => {
    const { asEma } = await family()
    const res = await asEma.post('/api/auth/logout', {}, { origin: 'https://evil.example' })
    expect(res.status).toBe(403)
  })
})

describe('invites', () => {
  it('only admins can invite', async () => {
    const { asLuca } = await family()
    expect((await asLuca.post('/api/invites', { name: 'Sara', role: 'member' })).status).toBe(403)
  })

  it('cannot be reused and checks usernames', async () => {
    const { app, asEma } = await family()
    const { url } = (await (await asEma.post('/api/invites', { name: 'Sara', role: 'member' })).json()) as {
      url: string
    }
    const token = url.split('/').pop()!
    const anon = client(app)
    expect(await (await anon.get(`/api/invites/${token}`)).json()).toEqual({
      name: 'Sara',
      householdName: 'Casa Licata',
    })
    const taken = await anon.post(`/api/invites/${token}/accept`, { ...lucaLogin })
    expect(taken.status).toBe(409)
    expect(await taken.json()).toEqual({ error: 'username_taken' })

    const ok = await anon.post(`/api/invites/${token}/accept`, {
      username: 'sara',
      password: 'password-sara-1',
    })
    expect(ok.status).toBe(201)
    const asSara = client(app, cookieFrom(ok))
    const cats = (await (await asSara.get('/api/categories')).json()) as unknown[]
    expect(cats.length).toBeGreaterThan(0)

    expect((await anon.get(`/api/invites/${token}`)).status).toBe(404)
    expect(
      (await anon.post(`/api/invites/${token}/accept`, { username: 'sara2', password: 'password-sara-2' }))
        .status,
    ).toBe(404)
  })

  it('expires after 7 days', async () => {
    const { app, asEma, db } = await family()
    const { url } = (await (await asEma.post('/api/invites', { name: 'Sara', role: 'member' })).json()) as {
      url: string
    }
    db.prepare(`UPDATE invites SET expires_at = '2000-01-01T00:00:00.000Z'`).run()
    expect((await client(app).get(`/api/invites/${url.split('/').pop()}`)).status).toBe(404)
  })

  it('lists members', async () => {
    const { asLuca } = await family()
    const members = (await (await asLuca.get('/api/members')).json()) as { name: string }[]
    expect(members.map((m) => m.name)).toEqual(['Ema', 'Luca'])
  })
})

describe('recovery', () => {
  it('resets the password with the code and rotates it', async () => {
    const { app, token } = await import('./helpers.ts').then((h) => h.freshApp())
    const anon = client(app)
    const setup = await anon.post('/api/setup', {
      token,
      household: { name: 'Casa', currency: 'EUR', locale: 'it' },
      admin: emaLogin,
    })
    const { recoveryCode } = (await setup.json()) as { recoveryCode: string }
    const oldSession = client(app, cookieFrom(setup))

    const res = await anon.post('/api/auth/recover', {
      username: 'ema',
      recoveryCode,
      newPassword: 'brand-new-password',
    })
    expect(res.status).toBe(200)
    const { recoveryCode: next } = (await res.json()) as { recoveryCode: string }
    expect(next).not.toBe(recoveryCode)
    expect((await oldSession.get('/api/auth/me')).status).toBe(401)

    const login = await anon.post('/api/auth/login', { username: 'ema', password: 'brand-new-password' })
    expect(login.status).toBe(200)

    const again = await anon.post('/api/auth/recover', {
      username: 'ema',
      recoveryCode,
      newPassword: 'another-password',
    })
    expect(again.status).toBe(401)
  })
})
