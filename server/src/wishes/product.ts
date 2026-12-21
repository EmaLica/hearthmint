import { isWebLink, parseAmount } from '@hearthmint/shared'

export type Product = {
  title: string | null
  image: string | null
  price: number | null
  currency: string | null
  shop: string | null
}

type Tag = { name: string; attrs: Record<string, string>; text: string }

const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€' }

function decode(s: string) {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (all, e: string) => {
    if (e[0] !== '#') return named[e.toLowerCase()] ?? all
    const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })
}

const clean = (s: string | undefined, max = 200) => decode(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max) || null

function tagEnd(html: string, from: number) {
  let quote = ''
  for (let i = from; i < html.length; i++) {
    const ch = html[i]!
    if (quote) {
      if (ch === quote) quote = ''
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '>') return i
  }
  return -1
}

function attributes(source: string) {
  const out: Record<string, string> = {}
  if (source.length > 8000) return out
  for (const m of source.matchAll(/([^\s=/"'>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    out[m[1]!.toLowerCase()] ??= m[2] ?? m[3] ?? m[4] ?? ''
  }
  return out
}

function* tags(html: string): Generator<Tag> {
  let i = 0
  while ((i = html.indexOf('<', i)) !== -1) {
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i)
      if (end === -1) return
      i = end + 3
      continue
    }
    const name = /^<(meta|title|script|style)(?=[\s/>])/i.exec(html.slice(i, i + 9))?.[1]?.toLowerCase()
    if (!name) {
      i++
      continue
    }
    const end = tagEnd(html, i)
    if (end === -1) return
    const attrs = attributes(html.slice(i + name.length + 1, end))
    i = end + 1
    let text = ''
    if (name !== 'meta') {
      const close = new RegExp(`</${name}`, 'gi')
      close.lastIndex = i
      const found = close.exec(html)
      if (!found) return
      text = html.slice(i, found.index)
      i = found.index + 1
    }
    yield { name, attrs, text }
  }
}

export function readPrice(value: unknown): number | null {
  let cents: number | null = null
  if (typeof value === 'number') cents = Math.round(value * 100)
  else if (typeof value === 'string') {
    const s = value.replace(/[^\d.,]/g, '')
    // schema.org vuole il punto come decimale, anche con più di due cifre
    cents = /^\d+\.\d+$/.test(s) ? Math.round(Number(s) * 100) : (parseAmount(s, 'en') ?? parseAmount(s, 'it'))
  }
  return cents !== null && cents > 0 && cents <= 100_000_000_000 ? cents : null
}

const readCurrency = (value: unknown) => {
  const s = typeof value === 'string' ? value.trim().toUpperCase() : ''
  return /^[A-Z]{3}$/.test(s) ? s : null
}

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v])

function findProduct(node: unknown, depth = 0): Json | null {
  if (depth > 6) return null
  for (const item of list(node)) {
    if (!isObject(item)) continue
    if (list(item['@type']).some((t) => typeof t === 'string' && /(^|\/)Product(Group)?$/.test(t))) return item
    const nested = findProduct(item['@graph'], depth + 1) ?? findProduct(item.mainEntity, depth + 1)
    if (nested) return nested
  }
  return null
}

function findOffer(product: Json): { price: number | null; currency: string | null } {
  const variants = list(product.hasVariant).filter(isObject).flatMap((v) => list(v.offers))
  for (const offer of [...list(product.offers), ...variants].filter(isObject)) {
    const spec = list(offer.priceSpecification).find(isObject)
    const price = readPrice(offer.price) ?? readPrice(offer.lowPrice) ?? readPrice(spec?.price)
    if (price) return { price, currency: readCurrency(offer.priceCurrency) ?? readCurrency(spec?.priceCurrency) }
  }
  return { price: null, currency: null }
}

function absolute(value: unknown, base: string) {
  const src = isObject(value) ? (value.url ?? value.contentUrl) : value
  if (typeof src !== 'string' || !src.trim()) return null
  try {
    const url = new URL(decode(src.trim()), base).href
    return isWebLink(url) && url.length <= 2000 ? url : null
  } catch {
    return null
  }
}

export function parseProduct(html: string, pageUrl: string): Product {
  const meta = new Map<string, string>()
  let pageTitle: string | null = null
  let product: Json | null = null

  for (const tag of tags(html)) {
    if (tag.name === 'title') pageTitle ??= clean(tag.text)
    else if (tag.name === 'meta') {
      const key = (tag.attrs.property ?? tag.attrs.name ?? tag.attrs.itemprop)?.toLowerCase()
      if (key && tag.attrs.content && !meta.has(key)) meta.set(key, tag.attrs.content)
    } else if (tag.name === 'script' && !product && tag.attrs.type?.toLowerCase().trim() === 'application/ld+json') {
      try {
        product = findProduct(JSON.parse(tag.text.trim()))
      } catch {}
    }
  }

  const offer = product ? findOffer(product) : { price: null, currency: null }
  const first = (...keys: string[]) => keys.map((k) => meta.get(k)).find(Boolean)
  const metaPrice = readPrice(first('product:price:amount', 'og:price:amount', 'price'))
  const metaCurrency = readCurrency(first('product:price:currency', 'og:price:currency', 'pricecurrency'))

  return {
    title: clean(typeof product?.name === 'string' ? product.name : undefined) ?? clean(meta.get('og:title')) ?? pageTitle,
    image:
      absolute(list(product?.image)[0], pageUrl) ??
      absolute(first('og:image:secure_url', 'og:image', 'og:image:url'), pageUrl),
    price: offer.price ?? metaPrice,
    currency: offer.price ? offer.currency : metaPrice ? metaCurrency : null,
    shop: clean(meta.get('og:site_name'), 80) ?? new URL(pageUrl).hostname.replace(/^www\./, '').slice(0, 80),
  }
}

export function decodeHtml(body: Buffer, type: string) {
  const head = body.subarray(0, 2048).toString('latin1')
  const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]{0,200}charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8'
  try {
    return new TextDecoder(charset).decode(body)
  } catch {
    return new TextDecoder().decode(body)
  }
}
