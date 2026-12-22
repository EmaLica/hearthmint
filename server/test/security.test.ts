import { describe, expect, it, vi } from 'vitest'
import { codeAt, matchingStep, stepAt } from '../src/auth/totp.ts'
import { record } from '../src/security/events.ts'
import type { PushPayload } from '../src/push/service.ts'
import { client, cookieFrom, emaLogin, family, lucaLogin } from './helpers.ts'

type Family = Awaited<ReturnType<typeof family>>
type Client = Family['asEma']
type Info = {
  twoFactor: boolean
  codesLeft: number
  sessions: { id: number; current: boolean }[]
  events: { kind: string; ip: string | null }[]
}

const read = async <T>(res: Response | Promise<Response>) => (await (await res).json()) as T
const info = (as: Client) => read<Info>(as.get('/api/security'))
const kinds = async (as: Client) => (await info(as)).events.map((e) => e.kind)
const ema = { password: emaLogin.password }
const login = (f: Family, extra: Record<string, unknown> = {}) =>
  client(f.app).post('/api/auth/login', { username: 'ema', password: emaLogin.password, ...extra })

async function withTotp() {
  const notifyUser = vi.fn(async (_userId: number, _payload: PushPayload) => {})
  const f = await family({ pusher: { notifyUser, notifyAll: async () => {} } })
  const { secret, uri } = await read<{ secret: string; uri: string }>(f.asEma.post('/api/security/2fa/start', ema))
  const { codes } = await read<{ codes: string[] }>(f.asEma.post('/api/security/2fa/enable', { code: codeAt(secret, stepAt(new Date()) - 1) }))
  // ogni codice vale una volta: il prossimo è quello di adesso, poi quello dopo
  const code = (offset = 0) => codeAt(secret, stepAt(new Date()) + offset)
  return { ...f, notifyUser, secret, uri, codes, code }
}

describe('totp', () => {
  it('matches the RFC 6238 vectors', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
    for (const [seconds, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']] as const) {
      expect(codeAt(secret, stepAt(new Date(seconds * 1000)))).toBe(code)
    }
    const now = new Date(1111111109_000)
    expect(matchingStep(secret, codeAt(secret, stepAt(now) - 1), now)).toBe(stepAt(now) - 1)
    expect(matchingStep(secret, codeAt(secret, stepAt(now) - 2), now)).toBeNull()
    expect(matchingStep(secret, 'abc', now)).toBeNull()
  })
})

describe('two-factor login', () => {
  it('asks for the code only after the right password, and accepts each code once', async () => {
    const f = await withTotp()
    expect(f.uri).toContain('otpauth://totp/Hearthmint:ema?secret=')
    expect(await read(login(f, { password: 'sbagliata-1' }))).toEqual({ error: 'invalid_credentials' })
    const first = await login(f)
    expect(first.status).toBe(401)
    expect(first.headers.get('set-cookie')).toBeNull()
    expect(await first.json()).toEqual({ error: 'code_required' })

    const code = f.code()
    expect((await login(f, { code })).status).toBe(200)
    expect(await read(login(f, { code }))).toEqual({ error: 'wrong_code' })
  })

  it('takes a backup code once', async () => {
    const f = await withTotp()
    expect(f.codes).toHaveLength(8)
    expect((await login(f, { code: f.codes[0]!.toLowerCase() })).status).toBe(200)
    expect((await login(f, { code: f.codes[0] })).status).toBe(401)
    expect((await info(f.asEma)).codesLeft).toBe(7)
    expect(await kinds(f.asEma)).toEqual(expect.arrayContaining(['backup_code_used', 'code_failed', 'login', 'totp_on']))
  })

  it('stops guessing even from many addresses', async () => {
    const f = await withTotp()
    const from = (ip: string, code: string) =>
      client(f.app).post('/api/auth/login', { username: 'ema', password: emaLogin.password, code }, { 'x-forwarded-for': ip })
    for (let i = 0; i < 5; i++) expect((await from(`8.8.8.${i}`, 'ABCDEF')).status).toBe(401)
    expect((await from('8.8.4.4', f.code())).status).toBe(429)
  })

  it('covers the password recovery too', async () => {
    const f = await withTotp()
    const { hashRecoveryCode } = await import('../src/auth/crypto.ts')
    const recoveryCode = '0000-1111-2222-3333'
    f.db.prepare('UPDATE users SET recovery_hash = ? WHERE username = ?').run(hashRecoveryCode(recoveryCode), 'ema')
    const body = { username: 'ema', recoveryCode, newPassword: 'nuova-password-1' }
    expect(await read(client(f.app).post('/api/auth/recover', body))).toEqual({ error: 'code_required' })
    expect((await login(f, { code: f.code() })).status).toBe(200)
    const done = await client(f.app).post('/api/auth/recover', { ...body, code: f.codes[1] })
    expect(done.status).toBe(200)
    expect((await info(client(f.app, cookieFrom(done)))).twoFactor).toBe(true)
  })

  it('needs password and code to be turned off', async () => {
    const f = await withTotp()
    expect((await f.asEma.post('/api/security/2fa/disable', { password: 'no' })).status).toBe(403)
    expect(await read(f.asEma.post('/api/security/2fa/disable', ema))).toEqual({ error: 'code_required' })
    const renewed = await read<{ codes: string[] }>(f.asEma.post('/api/security/2fa/codes', { ...ema, code: f.code() }))
    expect((await f.asEma.post('/api/security/2fa/disable', { ...ema, code: f.codes[2] })).status).toBe(403)
    expect((await f.asEma.post('/api/security/2fa/disable', { ...ema, code: renewed.codes[0] })).status).toBe(200)
    expect(await info(f.asEma)).toMatchObject({ twoFactor: false, codesLeft: 0 })
    expect((await login(f)).status).toBe(200)
  })

  it('is not on until a code confirms it, and never gives the secret back', async () => {
    const f = await family()
    const { secret } = await read<{ secret: string }>(f.asEma.post('/api/security/2fa/start', ema))
    expect((await f.asEma.post('/api/security/2fa/enable', { code: '12' })).status).toBe(403)
    expect((await login(f)).status).toBe(200)
    const text = (await (await f.asEma.get('/api/security')).text()) + (await (await f.asEma.get('/api/auth/me')).text())
    expect(text).not.toContain(secret)
  })
})

describe('sessions and password', () => {
  it('ends other devices, with their notifications, but only your own', async () => {
    const f = await family()
    const other = client(f.app, cookieFrom(await login(f)))
    const { sessions } = await info(f.asEma)
    const otherId = sessions.find((s) => !s.current)!.id
    f.db.prepare(`INSERT INTO push_subscriptions (user_id, session_id, endpoint, p256dh, auth, created_at) VALUES (1, ?, 'x', '', '', '')`).run(otherId)
    expect((await f.asLuca.del(`/api/security/sessions/${otherId}`)).status).toBe(404)
    expect((await f.asEma.del(`/api/security/sessions/${otherId}`)).status).toBe(200)
    expect((await other.get('/api/auth/me')).status).toBe(401)
    expect(f.db.prepare('SELECT count(*) AS n FROM push_subscriptions').get()).toEqual({ n: 0 })
    expect((await f.asLuca.get('/api/auth/me')).status).toBe(200)
  })

  it('changes the password and closes the other sessions', async () => {
    const f = await family()
    const other = client(f.app, cookieFrom(await login(f)))
    const change = (body: object) => f.asEma.post('/api/security/password', body)
    expect((await change({ password: 'sbagliata-1', newPassword: 'nuova-password-1' })).status).toBe(403)
    expect((await change({ ...ema, newPassword: 'corta' })).status).toBe(400)
    expect((await change({ ...ema, newPassword: 'nuova-password-1' })).status).toBe(200)
    expect((await f.asEma.get('/api/auth/me')).status).toBe(200)
    expect((await other.get('/api/auth/me')).status).toBe(401)
    expect((await login(f)).status).toBe(401)
    expect((await login(f, { password: 'nuova-password-1' })).status).toBe(200)
  })

  it('does not let a stolen session guess the password', async () => {
    const f = await family()
    for (let i = 0; i < 5; i++) await f.asEma.post('/api/security/2fa/start', { password: `no-${i}` })
    expect((await f.asEma.post('/api/security/2fa/start', ema)).status).toBe(429)
  })
})

describe('access log', () => {
  it('shows each person only their own events', async () => {
    const f = await family()
    await client(f.app).post('/api/auth/login', { username: 'luca', password: 'sbagliata-1' }, { 'x-forwarded-for': '9.9.9.9' })
    await client(f.app).post('/api/auth/login', { username: 'nessuno', password: 'sbagliata-1' })
    expect((await info(f.asLuca)).events).toEqual([expect.objectContaining({ kind: 'login_failed', ip: '9.9.9.9' })])
    expect((await info(f.asEma)).events).toEqual([])
  })

  it('forgets old events', async () => {
    const { db, luca } = await family()
    record(db, luca.id, 'login', undefined, new Date('2020-01-01'))
    for (let i = 0; i < 510; i++) record(db, luca.id, 'login_failed')
    expect(db.prepare('SELECT count(*) AS n FROM security_events').get()).toEqual({ n: 500 })
  })
})

describe('reset link', () => {
  const ask = (f: Family, id: number, body: object = ema) => f.asEma.post(`/api/admin/members/${id}/reset`, body)

  it('lets the person choose the password, drops the old access and leaves a trace', async () => {
    const f = await withTotp()
    expect(await read(ask(f, f.luca.id))).toEqual({ error: 'code_required' })
    const { url } = await read<{ url: string }>(ask(f, f.luca.id, { ...ema, code: f.code() }))
    expect(f.notifyUser).toHaveBeenCalledWith(f.luca.id, expect.objectContaining({ url: '/settings/security' }))
    expect(await read(f.asLuca.get('/api/security/notices'))).toEqual(['reset_link'])
    expect((await f.asLuca.get('/api/auth/me')).status).toBe(200)

    const anyone = client(f.app)
    expect(await read(anyone.get(`/api/auth${url}`))).toEqual({ name: 'Luca', username: 'luca' })
    const done = await anyone.post(`/api/auth${url}`, { newPassword: 'nuova-password-2' })
    expect(done.status).toBe(200)
    expect((await f.asLuca.get('/api/auth/me')).status).toBe(401)
    expect((await anyone.post(`/api/auth${url}`, { newPassword: 'nuova-password-3' })).status).toBe(404)
    expect((await anyone.post('/api/auth/login', lucaLogin)).status).toBe(401)

    const luca = client(f.app, cookieFrom(done))
    expect(await kinds(luca)).toEqual(['login_failed', 'password_reset', 'reset_link'])
    await luca.post('/api/security/notices/seen')
    expect(await read(luca.get('/api/security/notices'))).toEqual([])
  })

  it('can be cancelled by the person it is for, and expires', async () => {
    const f = await family()
    const first = await read<{ url: string }>(ask(f, f.luca.id))
    const second = await read<{ url: string }>(ask(f, f.luca.id))
    expect((await f.asLuca.get(`/api/auth${first.url}`)).status).toBe(404)
    await f.asLuca.del('/api/security/reset-link')
    expect((await f.asLuca.get(`/api/auth${second.url}`)).status).toBe(404)
    const third = await read<{ url: string }>(ask(f, f.luca.id))
    f.db.prepare(`UPDATE password_resets SET expires_at = '2020-01-01T00:00:00.000Z'`).run()
    expect((await client(f.app).post(`/api/auth${third.url}`, { newPassword: 'nuova-password-2' })).status).toBe(404)
  })

  it('is for admins, with their password, and not for themselves', async () => {
    const f = await family()
    expect((await f.asLuca.post('/api/admin/members/1/reset', { password: lucaLogin.password })).status).toBe(403)
    expect((await ask(f, f.luca.id, { password: 'sbagliata-1' })).status).toBe(403)
    expect((await ask(f, f.ema.id)).status).toBe(409)
    expect(f.db.prepare('SELECT count(*) AS n FROM password_resets').get()).toEqual({ n: 0 })
  })
})

describe('headers', () => {
  it('sends a policy with every answer', async () => {
    const { app } = await family()
    const res = await client(app).get('/api/health')
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })
})
