import { createApp } from '../src/app.ts'
import { openDb } from '../src/db/index.ts'
import { prepareSetup } from '../src/setup.ts'

type App = ReturnType<typeof createApp>

export function cookieFrom(res: Response): string {
  const raw = res.headers.get('set-cookie') ?? ''
  return raw.split(';')[0] ?? ''
}

export function client(app: App, cookie = '') {
  const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(path, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  return {
    get: (path: string) => send('GET', path),
    post: (path: string, body?: unknown, headers?: Record<string, string>) =>
      send('POST', path, body ?? {}, headers),
    patch: (path: string, body: unknown) => send('PATCH', path, body),
    put: (path: string, body: unknown) => send('PUT', path, body),
    del: (path: string) => send('DELETE', path),
  }
}

export const household = { name: 'Casa Licata', currency: 'EUR', locale: 'it' }
export const emaLogin = { name: 'Ema', username: 'ema', password: 'password-ema-1' }
export const lucaLogin = { username: 'luca', password: 'password-luca-1' }

export function freshApp() {
  const db = openDb(':memory:')
  const app = createApp({ db })
  const token = prepareSetup(db)!
  return { db, app, token }
}

export async function family() {
  const { db, app, token } = freshApp()
  const setup = await client(app).post('/api/setup', { token, household, admin: emaLogin })
  const asEma = client(app, cookieFrom(setup))
  const invite = (await (await asEma.post('/api/invites', { name: 'Luca', role: 'member' })).json()) as {
    url: string
  }
  const inviteToken = invite.url.split('/').pop()!
  const accepted = await client(app).post(`/api/invites/${inviteToken}/accept`, lucaLogin)
  const asLuca = client(app, cookieFrom(accepted))
  const ema = ((await (await asEma.get('/api/auth/me')).json()) as { user: { id: number } }).user
  const luca = ((await (await asLuca.get('/api/auth/me')).json()) as { user: { id: number } }).user
  return { db, app, asEma, asLuca, ema, luca }
}

export async function addMember(app: App, asAdmin: ReturnType<typeof client>, name: string, username: string) {
  const { url } = (await (await asAdmin.post('/api/invites', { name, role: 'member' })).json()) as { url: string }
  const res = await client(app).post(`/api/invites/${url.split('/').pop()}/accept`, {
    username,
    password: `password-${username}-1`,
  })
  const as = client(app, cookieFrom(res))
  const me = ((await (await as.get('/api/auth/me')).json()) as { user: { id: number } }).user
  return { as, me }
}

export async function firstCategory(as: ReturnType<typeof client>, name: string) {
  const cats = (await (await as.get('/api/categories')).json()) as { id: number; name: string }[]
  return cats.find((c) => c.name === name)!.id
}
