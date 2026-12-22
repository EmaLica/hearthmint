import { Readable } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { addDays, todayLocal } from '@hearthmint/shared'
import type { Net } from '../src/net/safe-fetch.ts'
import type { PushPayload } from '../src/push/service.ts'
import { runPauseReminders, runPriceChecks } from '../src/wishes/reminders.ts'
import { addWish, family } from './helpers.ts'

const today = todayLocal()
const url = 'https://shop.test/orologio'

type View = {
  id: number
  status: string
  pauseUntil: string | null
  autoCheck: boolean
  checkStopped: boolean
  parts: { id: number; options: { id: number; price: number | null }[] }[]
}

async function setup() {
  const notifyUser = vi.fn(async (_userId: number, _payload: PushPayload) => {})
  const pusher = { notifyUser, notifyAll: async () => {} }
  const f = await family({ pusher })
  const see = async (id: number) => (await (await f.asEma.get(`/api/wishes/${id}`)).json()) as View
  return { ...f, pusher, notifyUser, see }
}

function shop(page: () => { status?: number; price?: string; currency?: string }) {
  const transport = vi.fn(async (_url: URL) => {
    const { status = 200, price, currency = 'EUR' } = page()
    const html = price ? `<meta property="product:price:amount" content="${price}"><meta property="product:price:currency" content="${currency}">` : ''
    return { status, headers: { 'content-type': 'text/html' }, body: Readable.from([Buffer.from(html)]) }
  })
  const net: Net = { resolve: async () => [{ address: '8.8.8.8', family: 4 }], transport }
  return { net, transport }
}

describe('thinking it over', () => {
  it('asks once when the pause ends, and again only for a new pause', async () => {
    const { db, asEma, ema, pusher, notifyUser, see } = await setup()
    const wish = await addWish(asEma)
    const until = addDays(today, 7)
    await asEma.patch(`/api/wishes/${wish.id}`, { status: 'paused', pauseUntil: until })
    expect(await see(wish.id)).toMatchObject({ status: 'paused', pauseUntil: until })

    await runPauseReminders(db, pusher, addDays(today, 6))
    expect(notifyUser).not.toHaveBeenCalled()
    await runPauseReminders(db, pusher, until)
    await runPauseReminders(db, pusher, addDays(until, 1))
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(ema.id, expect.objectContaining({ title: 'Orologio: lo vuoi ancora?', url: `/wishes/${wish.id}` }))

    const later = addDays(until, 14)
    await asEma.patch(`/api/wishes/${wish.id}`, { pauseUntil: later })
    await runPauseReminders(db, pusher, later)
    expect(notifyUser).toHaveBeenCalledTimes(2)
  })

  it('forgets the date when the pause is over', async () => {
    const { db, asEma, pusher, notifyUser, see } = await setup()
    const wish = await addWish(asEma)
    await asEma.patch(`/api/wishes/${wish.id}`, { status: 'paused', pauseUntil: today })
    await asEma.patch(`/api/wishes/${wish.id}`, { name: 'Orologio nuovo' })
    expect((await see(wish.id)).pauseUntil).toBe(today)
    await asEma.patch(`/api/wishes/${wish.id}`, { status: 'active' })
    await asEma.patch(`/api/wishes/${wish.id}`, { status: 'paused' })
    expect((await see(wish.id)).pauseUntil).toBeNull()
    await runPauseReminders(db, pusher, addDays(today, 90))
    expect(notifyUser).not.toHaveBeenCalled()
  })

  it('keeps the threshold next to the other settings', async () => {
    const { asEma, asLuca } = await setup()
    await asEma.put('/api/wishes/settings', { reserve: 5000 })
    await asEma.put('/api/wishes/settings', { pauseOver: 20000 })
    expect(await (await asEma.get('/api/wishes/settings')).json()).toMatchObject({ reserve: 5000, pauseOver: 20000 })
    expect(await (await asLuca.get('/api/wishes/settings')).json()).toMatchObject({ reserve: 0, pauseOver: null })
    expect((await asEma.put('/api/wishes/settings', { pauseOver: 0 })).status).toBe(400)
  })
})

describe('target price', () => {
  it('tells when an update goes under it, not at every change', async () => {
    const { asEma, asLuca, notifyUser } = await setup()
    const wish = await addWish(asEma, { visibility: 'family', option: { price: 40000, targetPrice: 35000 } })
    const option = `/api/wishes/${wish.id}/options/${wish.parts[0]!.options[0]!.id}`
    await asEma.patch(option, { price: 36000 })
    expect(notifyUser).not.toHaveBeenCalled()
    await asEma.patch(option, { price: 34900 })
    await asEma.patch(option, { price: 34000 })
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser.mock.calls[0]![1].title).toContain('349,00')
    await asEma.patch(option, { price: 39000 })
    await asEma.patch(option, { price: 35000 })
    expect(notifyUser).toHaveBeenCalledTimes(2)
    expect(await (await asLuca.get(`/api/wishes/family/${wish.id}`)).text()).not.toContain('targetPrice')
  })
})

describe('daily price check', () => {
  const watchWish = async (as: Awaited<ReturnType<typeof setup>>['asEma']) => {
    const wish = await addWish(as, { option: { price: 40000, targetPrice: 35000, url } })
    await as.patch(`/api/wishes/${wish.id}`, { autoCheck: true })
    return wish
  }

  it('is off unless asked, and runs once a day', async () => {
    const { db, asEma, pusher, notifyUser, see } = await setup()
    const { net, transport } = shop(() => ({ price: '349.00' }))
    await addWish(asEma, { option: { price: 40000, url } })
    await runPriceChecks(db, pusher, net, today)
    expect(transport).not.toHaveBeenCalled()

    const wish = await watchWish(asEma)
    await runPriceChecks(db, pusher, net, today)
    await runPriceChecks(db, pusher, net, today)
    expect(transport).toHaveBeenCalledTimes(1)
    expect((await see(wish.id)).parts[0]!.options[0]!.price).toBe(34900)
    expect(notifyUser).toHaveBeenCalledTimes(1)
    await runPriceChecks(db, pusher, net, addDays(today, 1))
    expect(transport).toHaveBeenCalledTimes(2)
    expect(notifyUser).toHaveBeenCalledTimes(1)
  })

  it('reads only the chosen option of open wishes', async () => {
    const { db, asEma, pusher } = await setup()
    const { net, transport } = shop(() => ({ price: '100.00' }))
    const wish = await watchWish(asEma)
    await asEma.post(`/api/wishes/${wish.id}/parts/${wish.parts[0]!.id}/options`, { title: 'Altro', url: 'https://shop.test/altro' })
    await runPriceChecks(db, pusher, net, today)
    expect(transport.mock.calls.map(([u]) => u.href)).toEqual([url])
    await asEma.patch(`/api/wishes/${wish.id}`, { status: 'dropped' })
    await runPriceChecks(db, pusher, net, addDays(today, 1))
    expect(transport).toHaveBeenCalledTimes(1)
  })

  it('stops after three failures in a row and starts over when turned back on', async () => {
    const { db, asEma, pusher, see } = await setup()
    let day = 0
    const pages = [{ status: 403 }, {}, { price: '390.00' }, { status: 403 }, { price: '300', currency: 'USD' }, {}, { price: '380.00' }]
    const { net, transport } = shop(() => pages[day]!)
    const wish = await watchWish(asEma)
    for (; day < 7; day++) await runPriceChecks(db, pusher, net, addDays(today, day))
    expect(transport).toHaveBeenCalledTimes(6)
    const stopped = await see(wish.id)
    expect(stopped).toMatchObject({ autoCheck: false, checkStopped: true })
    expect(stopped.parts[0]!.options[0]!.price).toBe(39000)

    await asEma.patch(`/api/wishes/${wish.id}`, { autoCheck: true })
    expect(await see(wish.id)).toMatchObject({ autoCheck: true, checkStopped: false })
    day = 0
    await runPriceChecks(db, pusher, net, addDays(today, 8))
    expect(await see(wish.id)).toMatchObject({ autoCheck: true, checkStopped: false })
  })

  it('does not reach addresses inside the network', async () => {
    const { db, asEma, pusher } = await setup()
    const { net, transport } = shop(() => ({ price: '1.00' }))
    await watchWish(asEma)
    await runPriceChecks(db, pusher, { ...net, resolve: async () => [{ address: '192.168.1.1', family: 4 }] }, today)
    expect(transport).not.toHaveBeenCalled()
  })
})
