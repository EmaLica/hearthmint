import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Readable } from 'node:stream'
import { gzipSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { isPublicAddress } from '../src/net/address.ts'
import { nodeTransport, safeFetch, type Net, type Reply } from '../src/net/safe-fetch.ts'

const reply = (body: string | Buffer | Readable = 'ok', headers: Reply['headers'] = {}, status = 200): Reply => ({
  status,
  headers,
  body: body instanceof Readable ? body : Readable.from([Buffer.from(body)]),
})

function fakeNet(hosts: Record<string, string[]>, pages: Record<string, () => Reply>) {
  const transport = vi.fn(async (url: URL) => pages[url.href]?.() ?? reply('', {}, 404))
  const net: Net = {
    resolve: async (host) => {
      const found = hosts[host]
      if (!found) throw new Error('ENOTFOUND')
      return found.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }))
    },
    transport,
  }
  return { net, transport }
}

const opts = { accept: '*/*', limit: 100 }

describe('public addresses', () => {
  it.each([
    '127.0.0.1', '0.0.0.0', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '100.127.255.254',
    '224.0.0.1', '255.255.255.255', '::', '::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::7f00:1', 'fe80::1',
    'fd00::1', 'ff02::1', '2002:7f00:1::', '2001:db8::1', 'nope',
  ])('refuses %s', (address) => {
    expect(isPublicAddress(address)).toBe(false)
  })

  it.each(['8.8.8.8', '100.63.255.255', '100.128.0.1', '172.32.0.1', '2a00:1450:4002::1'])('accepts %s', (address) => {
    expect(isPublicAddress(address)).toBe(true)
  })
})

describe('safe fetch', () => {
  it.each([
    'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://192.168.1.10/', 'http://100.64.0.5/', 'http://[::1]/',
    'http://[::ffff:127.0.0.1]/', 'https://shop.test:8790/',
  ])('never connects to %s', async (url) => {
    const { net, transport } = fakeNet({ 'shop.test': ['8.8.8.8'] }, {})
    await expect(safeFetch(url, opts, net)).rejects.toMatchObject({ code: 'not_allowed' })
    expect(transport).not.toHaveBeenCalled()
  })

  it.each(['ftp://shop.test/', 'file:///etc/passwd', 'javascript:alert(1)', 'https://user:pw@shop.test/', 'shop'])(
    'rejects %s as a link',
    async (url) => {
      const { net } = fakeNet({ 'shop.test': ['8.8.8.8'] }, {})
      await expect(safeFetch(url, opts, net)).rejects.toMatchObject({ code: 'bad_url' })
    },
  )

  it('refuses a host when even one of its addresses is private', async () => {
    const { net, transport } = fakeNet({ 'mixed.test': ['8.8.8.8', '192.168.1.1'], 'six.test': ['8.8.8.8', '::1'] }, {})
    await expect(safeFetch('https://mixed.test/', opts, net)).rejects.toMatchObject({ code: 'not_allowed' })
    await expect(safeFetch('https://six.test/', opts, net)).rejects.toMatchObject({ code: 'not_allowed' })
    expect(transport).not.toHaveBeenCalled()
  })

  it('checks every redirect again', async () => {
    const { net, transport } = fakeNet(
      { 'shop.test': ['8.8.8.8'], 'nas.test': ['192.168.1.20'] },
      {
        'https://shop.test/ip': () => reply('', { location: 'http://192.168.1.1/' }, 302),
        'https://shop.test/host': () => reply('', { location: 'https://nas.test/' }, 301),
        'https://shop.test/scheme': () => reply('', { location: 'file:///etc/passwd' }, 302),
      },
    )
    await expect(safeFetch('https://shop.test/ip', opts, net)).rejects.toMatchObject({ code: 'not_allowed' })
    await expect(safeFetch('https://shop.test/host', opts, net)).rejects.toMatchObject({ code: 'not_allowed' })
    await expect(safeFetch('https://shop.test/scheme', opts, net)).rejects.toMatchObject({ code: 'bad_url' })
    expect(transport).toHaveBeenCalledTimes(3)
  })

  it('follows three redirects and no more', async () => {
    const hop = (n: number) => () => reply('', { location: `/${n}` }, 302)
    const pages = {
      'https://shop.test/0': hop(1),
      'https://shop.test/1': hop(2),
      'https://shop.test/2': hop(3),
      'https://shop.test/3': () => reply('here'),
    }
    const { net } = fakeNet({ 'shop.test': ['8.8.8.8'] }, pages)
    expect((await safeFetch('https://shop.test/0', opts, net)).body.toString()).toBe('here')
    const longer = fakeNet({ 'shop.test': ['8.8.8.8'] }, { ...pages, 'https://shop.test/3': hop(4) })
    await expect(safeFetch('https://shop.test/0', opts, longer.net)).rejects.toMatchObject({ code: 'unreachable' })
  })

  it('counts the bytes it receives, whatever the headers say', async () => {
    const { net } = fakeNet(
      { 'shop.test': ['8.8.8.8'] },
      {
        'https://shop.test/big': () => reply('x'.repeat(101), { 'content-length': '5' }),
        'https://shop.test/bomb': () => reply(gzipSync('x'.repeat(50_000)), { 'content-encoding': 'gzip' }),
      },
    )
    await expect(safeFetch('https://shop.test/big', opts, net)).rejects.toMatchObject({ code: 'too_large' })
    await expect(safeFetch('https://shop.test/bomb', opts, net)).rejects.toMatchObject({ code: 'too_large' })
    expect((await safeFetch('https://shop.test/big', { ...opts, truncate: true }, net)).body).toHaveLength(100)
  })

  it('gives up when the whole request takes too long', async () => {
    const { net } = fakeNet({ 'shop.test': ['8.8.8.8'] }, { 'https://shop.test/': () => reply(new Readable({ read() {} })) })
    await expect(safeFetch('https://shop.test/', opts, { ...net, timeoutMs: 20 })).rejects.toMatchObject({ code: 'timeout' })
  })

  it('says when the shop refuses', async () => {
    const { net } = fakeNet({ 'shop.test': ['8.8.8.8'] }, { 'https://shop.test/': () => reply('', {}, 403) })
    await expect(safeFetch('https://shop.test/', opts, net)).rejects.toMatchObject({ code: 'refused' })
  })

  it('connects to the address it was given, not to a new lookup', async () => {
    const server = createServer((req, res) => res.end(req.headers.host))
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    const { port } = server.address() as AddressInfo
    try {
      const res = await nodeTransport(
        new URL(`http://shop.invalid:${port}/`),
        [{ address: '127.0.0.1', family: 4 }],
        '*/*',
        new AbortController().signal,
      )
      expect(Buffer.concat(await res.body.toArray()).toString()).toBe(`shop.invalid:${port}`)
    } finally {
      server.close()
    }
  })
})
