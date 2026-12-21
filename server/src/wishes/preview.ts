import { Hono } from 'hono'
import { z } from 'zod'
import type { DB } from '../db/index.ts'
import { requireUser, type AppEnv } from '../auth/middleware.ts'
import { RateLimiter } from '../auth/rate-limit.ts'
import { FetchError, safeFetch, type Net } from '../net/safe-fetch.ts'
import { imageType } from './images.ts'
import { decodeHtml, parseProduct } from './product.ts'

const MAX_HTML = 1024 * 1024
const MAX_IMAGE = 3 * 1024 * 1024

const input = z.object({ url: z.string().trim().min(1).max(2000) })

export async function fetchProduct(url: string, net?: Net) {
  const page = await safeFetch(url, { accept: 'text/html,application/xhtml+xml', limit: MAX_HTML, truncate: true }, net)
  if (page.type && !/html|xml/i.test(page.type)) throw new FetchError('unreachable')
  return parseProduct(decodeHtml(page.body, page.type), page.url)
}

export function previewRoutes(db: DB, net?: Net) {
  const app = new Hono<AppEnv>()
  app.use(requireUser(db))
  const limiter = new RateLimiter(30, 10 * 60 * 1000)

  app.use(async (c, next) => {
    const key = String(c.get('user').id)
    if (limiter.blocked(key)) return c.json({ error: 'too_many_attempts' }, 429)
    limiter.fail(key)
    await next()
  })

  const status = (err: FetchError) => (err.code === 'bad_url' || err.code === 'not_allowed' ? 400 : 422)

  app.post('/', async (c) => {
    const parsed = input.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'bad_url' }, 400)
    try {
      return c.json(await fetchProduct(parsed.data.url, net))
    } catch (err) {
      if (err instanceof FetchError) return c.json({ error: err.code }, status(err))
      throw err
    }
  })

  app.post('/image', async (c) => {
    const parsed = input.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'bad_url' }, 400)
    try {
      const image = await safeFetch(parsed.data.url, { accept: 'image/webp,image/png,image/jpeg', limit: MAX_IMAGE }, net)
      const mime = imageType(image.body)
      if (!mime) return c.json({ error: 'bad_image' }, 422)
      return c.body(new Uint8Array(image.body), 200, {
        'content-type': mime,
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      })
    } catch (err) {
      if (err instanceof FetchError) return c.json({ error: err.code }, status(err))
      throw err
    }
  })

  return app
}
