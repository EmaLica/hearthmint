import { describe, expect, it } from 'vitest'
import { decodeHtml, parseProduct, readPrice } from '../src/wishes/product.ts'

const page = 'https://www.shop.test/p/1'

describe('product data', () => {
  it('prefers JSON-LD', () => {
    const html = `<title>Shop | Forerunner</title><meta property="og:title" content="Altro">
      <script type="application/ld+json">{"@graph":[{"@type":"BreadcrumbList"},{"@type":"Product","name":"Forerunner 265 &amp; fascia",
      "image":["/img/265.jpg"],"offers":{"@type":"Offer","price":"449.99","priceCurrency":"EUR"}}]}</script>`
    expect(parseProduct(html, page)).toEqual({
      title: 'Forerunner 265 & fascia',
      image: 'https://www.shop.test/img/265.jpg',
      price: 44999,
      currency: 'EUR',
      shop: 'shop.test',
    })
  })

  it('reads aggregate offers and price specifications', () => {
    const ld = (offers: unknown) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'X', offers })}</script>`
    expect(parseProduct(ld({ lowPrice: 1200, priceCurrency: 'usd' }), page)).toMatchObject({ price: 120000, currency: 'USD' })
    expect(parseProduct(ld([{ priceSpecification: { price: '89.5', priceCurrency: 'EUR' } }]), page)).toMatchObject({ price: 8950, currency: 'EUR' })
  })

  it('falls back to Open Graph and then to the title', () => {
    const og = `<script type="application/ld+json">{broken</script><meta content='Ruote' property='og:title'>
      <meta property="og:image" content="javascript:alert(1)"><meta property="product:price:amount" content="1.299,00">
      <meta property="product:price:currency" content="EUR"><meta property="og:site_name" content="Bici">`
    expect(parseProduct(og, page)).toEqual({ title: 'Ruote', image: null, price: 129900, currency: 'EUR', shop: 'Bici' })
    expect(parseProduct('<TITLE>\n Solo titolo </TITLE>', page)).toMatchObject({ title: 'Solo titolo', price: null, currency: null })
    expect(parseProduct('<meta property="og:title', page).title).toBeNull()
  })

  it('stays fast on hostile markup', () => {
    const started = Date.now()
    parseProduct('<script '.repeat(130_000), page)
    parseProduct('<meta a="'.repeat(110_000), page)
    parseProduct('<title>'.repeat(140_000), page)
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('reads prices and charsets', () => {
    expect(readPrice('449.000')).toBe(44900)
    expect(readPrice('€ 1.299,50')).toBe(129950)
    expect(readPrice('gratis')).toBeNull()
    expect(readPrice(0)).toBeNull()
    expect(decodeHtml(Buffer.from('perch\xe9', 'latin1'), 'text/html; charset=iso-8859-1')).toBe('perché')
  })
})
