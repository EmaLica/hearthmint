import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it, vi } from 'vitest'
import { migrate } from '../src/db/index.ts'
import { migrations } from '../src/db/migrations.ts'
import type { Net } from '../src/net/safe-fetch.ts'
import { addWish, client, family, png, type Wish } from './helpers.ts'

const json = async (res: Response | Promise<Response>) => (await (await res).json()) as Wish

describe('wishes', () => {
  it('starts with one unnamed part and its option already chosen', async () => {
    const { asEma } = await family()
    const wish = await addWish(asEma, { option: { url: 'https://shop.test/265', price: 40000, shipping: 990, duties: 100, otherCosts: 10 } })
    expect(wish).toMatchObject({ status: 'active', total: 41100, partial: false, visibility: 'private', priority: 'medium' })
    expect(wish.parts).toHaveLength(1)
    expect(wish.parts[0]).toMatchObject({ name: '', chosenId: wish.parts[0]!.options[0]!.id })
    expect(wish.parts[0]!.options[0]!.title).toBe('Orologio')
  })

  it('sums the chosen options and says when the total is partial', async () => {
    const { asEma } = await family()
    const wish = await addWish(asEma, { name: 'Bici TT', option: { title: 'Telaio A', price: 100000 } })
    const withPart = await json(asEma.post(`/api/wishes/${wish.id}/parts`, { name: 'Ruote' }))
    expect(withPart).toMatchObject({ total: 100000, partial: true })

    const wheels = withPart.parts[1]!
    await asEma.post(`/api/wishes/${wish.id}/parts/${wheels.id}/options`, { title: 'Senza prezzo', shipping: 500 })
    const second = (await (await asEma.post(`/api/wishes/${wish.id}/parts/${wheels.id}/options`, { title: 'Carbonio', price: 80000, shipping: 2000 })).json()) as { optionId: number; wish: Wish }
    expect(second.wish).toMatchObject({ total: 100000, partial: true })

    const chosen = await json(asEma.patch(`/api/wishes/${wish.id}/parts/${wheels.id}`, { chosenId: second.optionId }))
    expect(chosen).toMatchObject({ total: 182000, partial: false })
    expect(await json(asEma.del(`/api/wishes/${wish.id}/options/${second.optionId}`))).toMatchObject({ total: 100000, partial: true })

    const empty = await addWish(asEma, { option: undefined })
    expect(empty).toMatchObject({ total: null, partial: true })
  })

  it('cannot choose an option from another part or drop the last part', async () => {
    const { asEma } = await family()
    const a = await addWish(asEma)
    const b = await addWish(asEma)
    const res = await asEma.patch(`/api/wishes/${a.id}/parts/${a.parts[0]!.id}`, { chosenId: b.parts[0]!.options[0]!.id })
    expect(res.status).toBe(404)
    expect((await asEma.del(`/api/wishes/${a.id}/parts/${a.parts[0]!.id}`)).status).toBe(409)
  })

  it('writes a price row only when the price changes', async () => {
    const { asEma } = await family()
    const wish = await addWish(asEma)
    const path = `/api/wishes/${wish.id}/options/${wish.parts[0]!.options[0]!.id}`
    await asEma.patch(path, { price: 35000 })
    await asEma.patch(path, { price: 35000, pros: 'Leggero' })
    const after = await json(asEma.patch(path, { price: 42000 }))
    expect(after.parts[0]!.options[0]!.history).toMatchObject({ min: 35000, max: 42000, change: 2000 })
    expect(after.parts[0]!.options[0]!.history!.points).toHaveLength(3)
  })

  it('accepts only web links', async () => {
    const { asEma } = await family()
    for (const url of ['javascript:alert(1)', 'data:text/html,x', 'https://me:pw@shop.test/', 'shop.test']) {
      expect((await asEma.post('/api/wishes', { name: 'X', option: { url } })).status).toBe(400)
    }
  })

  it('is a 404 for everybody else, admin included', async () => {
    const { app, asEma, asLuca } = await family()
    const wish = await addWish(asLuca)
    const part = wish.parts[0]!
    const option = part.options[0]!
    const image = `/api/wishes/${wish.id}/options/${option.id}/image`
    expect((await asLuca.upload(image, png)).status).toBe(200)

    const tries = [
      asEma.get(`/api/wishes/${wish.id}`),
      asEma.patch(`/api/wishes/${wish.id}`, { name: 'Mio' }),
      asEma.del(`/api/wishes/${wish.id}`),
      asEma.post(`/api/wishes/${wish.id}/parts`, { name: 'X' }),
      asEma.patch(`/api/wishes/${wish.id}/parts/${part.id}`, { name: 'X' }),
      asEma.del(`/api/wishes/${wish.id}/parts/${part.id}`),
      asEma.post(`/api/wishes/${wish.id}/parts/${part.id}/options`, { title: 'X' }),
      asEma.patch(`/api/wishes/${wish.id}/options/${option.id}`, { price: 1 }),
      asEma.del(`/api/wishes/${wish.id}/options/${option.id}`),
      asEma.get(image),
      asEma.upload(image, png),
      asEma.del(image),
    ]
    const missing = await (await asEma.get('/api/wishes/9999')).text()
    for (const res of await Promise.all(tries)) {
      expect(res.status).toBe(404)
      expect(await res.text()).toBe(missing)
    }
    expect(await (await asEma.get('/api/wishes')).json()).toEqual([])
    expect((await client(app).get(image)).status).toBe(401)
  })
})

describe('wish images', () => {
  it('stores and serves what the client uploaded', async () => {
    const { asEma } = await family()
    const wish = await addWish(asEma)
    const path = `/api/wishes/${wish.id}/options/${wish.parts[0]!.options[0]!.id}/image`
    const saved = await json(asEma.upload(path, png))
    expect(saved.image).toContain(path)
    const res = await asEma.get(saved.image!)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('cache-control')).toBe('private, no-cache')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(png)
    expect((await json(asEma.del(path))).image).toBeNull()
  })

  it('refuses svg, fake images and big files', async () => {
    const { asEma } = await family()
    const wish = await addWish(asEma)
    const path = `/api/wishes/${wish.id}/options/${wish.parts[0]!.options[0]!.id}/image`
    const bytes = (s: string) => new Uint8Array(Buffer.from(s))
    expect((await asEma.upload(path, bytes('<svg xmlns="http://www.w3.org/2000/svg"/>'))).status).toBe(415)
    expect((await asEma.upload(path, bytes('GIF89a'))).status).toBe(415)
    const big = new Uint8Array(1024 * 1024 + 1)
    big.set(png)
    expect((await asEma.upload(path, big)).status).toBe(413)
  })
})

describe('link preview', () => {
  const pages: Record<string, [string | Uint8Array, string]> = {
    'https://shop.test/265': ['<meta property="og:title" content="Forerunner 265"><meta property="og:image" content="/a.png">', 'text/html'],
    'https://shop.test/a.png': [png, 'image/png'],
    'https://shop.test/a.svg': ['<svg/>', 'image/png'],
  }
  const net: Net = {
    resolve: async (host) => [{ address: host === 'nas.test' ? '192.168.1.2' : '8.8.8.8', family: 4 }],
    transport: vi.fn(async (url: URL) => {
      const [body, type] = pages[url.href] ?? ['', '']
      return { status: type ? 200 : 403, headers: { 'content-type': type }, body: Readable.from([Buffer.from(body)]) }
    }),
  }

  it('needs a session and returns what it found without saving it', async () => {
    const { app, asEma } = await family({ net })
    expect((await client(app).post('/api/wishes/preview', { url: 'https://shop.test/265' })).status).toBe(401)
    const res = await asEma.post('/api/wishes/preview', { url: 'https://shop.test/265' })
    expect(await res.json()).toMatchObject({ title: 'Forerunner 265', image: 'https://shop.test/a.png', price: null })
    expect(await (await asEma.get('/api/wishes')).json()).toEqual([])
  })

  it('applies the same rules to pages and images', async () => {
    const { asEma } = await family({ net })
    const code = async (path: string, url: string) => ((await (await asEma.post(path, { url })).json()) as { error: string }).error
    for (const path of ['/api/wishes/preview', '/api/wishes/preview/image']) {
      expect(await code(path, 'https://nas.test/')).toBe('not_allowed')
      expect(await code(path, 'http://127.0.0.1/')).toBe('not_allowed')
      expect(await code(path, 'https://shop.test/blocked')).toBe('refused')
    }
    const image = await asEma.post('/api/wishes/preview/image', { url: 'https://shop.test/a.png' })
    expect(image.headers.get('content-type')).toBe('image/png')
    expect(await code('/api/wishes/preview/image', 'https://shop.test/a.svg')).toBe('bad_image')
  })

  it('is rate limited per person', async () => {
    const { asEma, asLuca } = await family({ net })
    for (let i = 0; i < 30; i++) await asEma.post('/api/wishes/preview', { url: 'x' })
    expect((await asEma.post('/api/wishes/preview', { url: 'https://shop.test/265' })).status).toBe(429)
    expect((await asLuca.post('/api/wishes/preview', { url: 'https://shop.test/265' })).status).toBe(200)
  })
})

describe('wishes migration', () => {
  it('keeps everything that was already there', () => {
    const db = new DatabaseSync(':memory:')
    db.exec('PRAGMA foreign_keys = ON')
    for (const sql of migrations.slice(0, 8)) db.exec(sql)
    db.exec(`PRAGMA user_version = 8;
      INSERT INTO users (id, name, username, password_hash, role, color, created_at) VALUES (1, 'Ema', 'ema', 'x', 'admin', '#fff', '');
      INSERT INTO accounts (id, name, kind, scope, opening_balance, created_at) VALUES (1, 'Conto', 'checking', 'personal', 5000, ''), (2, 'Laptop', 'savings', 'personal', 0, '');
      INSERT INTO account_owners VALUES (1, 1), (2, 1);
      INSERT INTO goals (id, name, target, account_id, created_by, created_at, scope) VALUES (1, 'Laptop', 100000, 2, 1, '', 'personal');
      INSERT INTO transactions (id, account_id, created_by, kind, amount, date, transfer_account_id, created_at, updated_at)
        VALUES ('a', 1, 1, 'transfer', 700, '2026-12-01', 2, '', ''), ('b', 1, 1, 'expense', 300, '2026-12-02', NULL, '', '');`)
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name)
    const columns = tables.map((t) => (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name).join(', '))
    const dump = () => JSON.stringify(tables.map((t, i) => db.prepare(`SELECT ${columns[i]} FROM ${t}`).all()))
    const before = dump()
    migrate(db)
    expect(dump()).toBe(before)
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: migrations.length })
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })
})
