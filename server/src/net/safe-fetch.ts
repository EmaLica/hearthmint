import { lookup } from 'node:dns/promises'
import * as http from 'node:http'
import * as https from 'node:https'
import { isIP } from 'node:net'
import { Readable } from 'node:stream'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'
import { isWebLink } from '@hearthmint/shared'
import { isPublicAddress } from './address.ts'

export type Address = { address: string; family: number }
export type Reply = {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: Readable
}
export type Resolver = (host: string) => Promise<Address[]>
export type Transport = (url: URL, addresses: Address[], accept: string, signal: AbortSignal) => Promise<Reply>
export type Net = { resolve: Resolver; transport: Transport; timeoutMs?: number }

export type FetchProblem = 'bad_url' | 'not_allowed' | 'refused' | 'unreachable' | 'timeout' | 'too_large'

export class FetchError extends Error {
  constructor(public code: FetchProblem) {
    super(code)
  }
}

const MAX_REDIRECTS = 3
const TIMEOUT = 6000

// la connessione usa gli indirizzi già controllati: una seconda risposta DNS non conta
export const nodeTransport: Transport = (url, addresses, accept, signal) =>
  new Promise((resolve, reject) => {
    const { request } = url.protocol === 'https:' ? https : http
    const req = request(
      url,
      {
        agent: false,
        signal,
        headers: {
          accept,
          'accept-encoding': 'identity',
          'accept-language': 'it,en;q=0.8',
          'user-agent': 'Mozilla/5.0 (compatible; Hearthmint link preview)',
        },
        lookup: (_host, options, callback) => {
          if (options.all) callback(null, addresses)
          else callback(null, addresses[0]!.address, addresses[0]!.family)
        },
      },
      (res) => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: res }),
    )
    req.on('error', reject)
    req.end()
  })

export const systemNet: Net = {
  resolve: (host) => lookup(host, { all: true }),
  transport: nodeTransport,
}

function parseTarget(value: string, base?: URL): URL {
  let url: URL
  try {
    url = new URL(value, base)
  } catch {
    throw new FetchError('bad_url')
  }
  if (!isWebLink(url.href)) throw new FetchError('bad_url')
  if (url.port && url.port !== '80' && url.port !== '443') throw new FetchError('not_allowed')
  return url
}

async function allowedAddresses(url: URL, net: Net): Promise<Address[]> {
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const family = isIP(host)
  const found = family ? [{ address: host, family }] : await net.resolve(host).catch(() => [])
  if (!found.length) throw new FetchError('unreachable')
  if (!found.every((a) => isPublicAddress(a.address))) throw new FetchError('not_allowed')
  return found
}

function decoder(encoding: string) {
  if (encoding === 'gzip' || encoding === 'x-gzip') return createGunzip()
  if (encoding === 'br') return createBrotliDecompress()
  if (encoding === 'deflate') return createInflate()
  return null
}

async function readBody(reply: Reply, limit: number, truncate: boolean): Promise<Buffer> {
  let received = 0
  const encoding = String(reply.headers['content-encoding'] ?? '').trim().toLowerCase()
  const inflate = decoder(encoding)
  let source: Readable = reply.body
  if (inflate) {
    // il tetto vale sui byte in arrivo e anche su quelli decompressi
    reply.body.on('data', (chunk: Buffer) => {
      received += chunk.length
      if (received > limit) inflate.destroy(new FetchError('too_large'))
    })
    reply.body.on('error', (err) => inflate.destroy(err))
    source = reply.body.pipe(inflate)
  } else if (encoding && encoding !== 'identity') {
    throw new FetchError('unreachable')
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of source as AsyncIterable<Buffer>) {
    const room = limit - size
    if (chunk.length > room) {
      if (!truncate) throw new FetchError('too_large')
      chunks.push(chunk.subarray(0, room))
      break
    }
    chunks.push(chunk)
    size += chunk.length
  }
  return Buffer.concat(chunks)
}

export type Fetched = { url: string; type: string; body: Buffer }

export async function safeFetch(
  target: string,
  opts: { accept: string; limit: number; truncate?: boolean },
  net: Net = systemNet,
): Promise<Fetched> {
  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new FetchError('timeout'))
      abort.abort()
    }, net.timeoutMs ?? TIMEOUT)
  })
  let open: Readable | undefined

  async function run(): Promise<Fetched> {
    let url = parseTarget(target)
    for (let hop = 0; ; hop++) {
      const addresses = await allowedAddresses(url, net)
      abort.signal.throwIfAborted()
      const reply = await net.transport(url, addresses, opts.accept, abort.signal)
      open = reply.body
      open.on('error', () => {})
      const location = reply.headers.location
      if (reply.status >= 300 && reply.status < 400 && typeof location === 'string') {
        reply.body.destroy()
        if (hop === MAX_REDIRECTS) throw new FetchError('unreachable')
        url = parseTarget(location, url)
        continue
      }
      if ([401, 403, 405, 429, 503].includes(reply.status)) throw new FetchError('refused')
      if (reply.status < 200 || reply.status >= 300) throw new FetchError('unreachable')
      const declared = Number(reply.headers['content-length'])
      if (!opts.truncate && declared > opts.limit) throw new FetchError('too_large')
      const body = await readBody(reply, opts.limit, !!opts.truncate)
      return { url: url.href, type: String(reply.headers['content-type'] ?? ''), body }
    }
  }

  try {
    return await Promise.race([run(), expired])
  } catch (err) {
    throw err instanceof FetchError ? err : new FetchError('unreachable')
  } finally {
    clearTimeout(timer)
    abort.abort()
    open?.destroy()
  }
}
