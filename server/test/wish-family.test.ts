import { describe, expect, it, vi } from 'vitest'
import { todayLocal } from '@hearthmint/shared'
import type { PushPayload } from '../src/push/service.ts'
import { addAccount, addMember, addWish, family, png } from './helpers.ts'

type Client = Awaited<ReturnType<typeof family>>['asEma']
type Shared = { id: number; ownerId: number; name: string; reservedBy?: { id: number; name: string } | null }
type Group = { user: { id: number; name: string }; wishes: Shared[] }
type Notice = { id: number; wishId: number | null; wishName: string; closedReason: string | null; owner: { name: string } }

const read = async <T>(res: Response | Promise<Response>) => (await (await res).json()) as T

async function setup() {
  const notifyUser = vi.fn(async (_userId: number, _payload: PushPayload) => {})
  const f = await family({ pusher: { notifyUser, notifyAll: async () => {} } })
  const giulia = await addMember(f.app, f.asEma, 'Giulia', 'giulia')
  // Ema è admin e proprietario: è il caso in cui un indizio scapperebbe più facilmente
  const wish = await addWish(f.asEma, { visibility: 'family' })
  const reservations = (as: Client) => read<Notice[]>(as.get('/api/wishes/reservations'))
  return { ...f, giulia, wish, notifyUser, reservations }
}

describe('family wishes', () => {
  it('groups shared wishes by person and never shows private ones', async () => {
    const { asEma, asLuca, wish } = await setup()
    await addWish(asEma, { name: 'Segreto' })
    await addWish(asLuca, { name: 'Cuffie', visibility: 'family' })
    const groups = await read<Group[]>(asLuca.get('/api/wishes/family'))
    expect(groups.map((g) => [g.user.name, g.wishes.map((w) => w.name)])).toEqual([['Ema', ['Orologio']], ['Luca', ['Cuffie']]])
    expect((await asLuca.get(`/api/wishes/family/${wish.id}`)).status).toBe(200)
    expect((await asLuca.get(`/api/wishes/${wish.id}`)).status).toBe(404)
    expect((await asLuca.patch(`/api/wishes/${wish.id}`, { name: 'X' })).status).toBe(404)
  })

  it('does not tell others how much was set aside or spent', async () => {
    const { asEma, asLuca, wish } = await setup()
    await asEma.post(`/api/wishes/${wish.id}/goal`)
    const text = await (await asLuca.get('/api/wishes/family')).text()
    for (const key of ['goal', 'saved', 'spent', 'missing', 'purchase']) expect(text).not.toContain(key)
  })

  it('serves the pictures only while the wish is shared', async () => {
    const { asEma, asLuca, wish } = await setup()
    const image = `/api/wishes/${wish.id}/options/${wish.parts[0]!.options[0]!.id}/image`
    await asEma.upload(image, png)
    expect((await asLuca.get(image)).status).toBe(200)
    expect((await asLuca.upload(image, png)).status).toBe(404)
    await asEma.patch(`/api/wishes/${wish.id}`, { visibility: 'private' })
    expect((await asLuca.get(image)).status).toBe(404)
    expect((await asLuca.get(`/api/wishes/family/${wish.id}`)).status).toBe(404)
  })
})

describe('reservations', () => {
  it('are visible to the others and one at a time', async () => {
    const { asLuca, giulia, wish, luca, reservations } = await setup()
    expect((await asLuca.post(`/api/wishes/${wish.id}/reserve`)).status).toBe(201)
    expect((await asLuca.post(`/api/wishes/${wish.id}/reserve`)).status).toBe(200)
    expect((await giulia.as.post(`/api/wishes/${wish.id}/reserve`)).status).toBe(409)
    expect((await read<Shared>(giulia.as.get(`/api/wishes/family/${wish.id}`))).reservedBy).toMatchObject({ id: luca.id, name: 'Luca' })

    await giulia.as.del(`/api/wishes/${wish.id}/reserve`)
    expect(await reservations(asLuca)).toEqual([expect.objectContaining({ wishId: wish.id, closedReason: null })])
    await asLuca.del(`/api/wishes/${wish.id}/reserve`)
    expect((await giulia.as.post(`/api/wishes/${wish.id}/reserve`)).status).toBe(201)
  })

  it('leave no trace in anything the owner can read', async () => {
    const { db, asEma, asLuca, wish, notifyUser } = await setup()
    const reads = [
      '/api/wishes', `/api/wishes/${wish.id}`, `/api/wishes/${wish.id}/afford`, '/api/wishes/plan', '/api/wishes/family',
      `/api/wishes/family/${wish.id}`, '/api/wishes/reservations', '/api/members', '/api/admin/members', '/api/transactions',
      '/api/family/summary', '/api/requests', '/api/goals', '/api/summary',
    ]
    const look = async () => {
      const seen: unknown[] = []
      for (const path of reads) {
        const res = await asEma.get(path)
        const body = (await res.text()).replace(/"lastSeenAt":"[^"]*"/g, '')
        seen.push([path, res.status, body, res.headers.get('etag'), res.headers.get('last-modified')])
      }
      for (const res of [await asEma.post(`/api/wishes/${wish.id}/reserve`), await asEma.del(`/api/wishes/${wish.id}/reserve`)]) {
        seen.push([res.status, await res.text()])
      }
      return seen
    }
    const updatedAt = () => db.prepare('SELECT updated_at FROM wishes WHERE id = ?').get(wish.id)
    const before = [await look(), updatedAt()]
    await asLuca.post(`/api/wishes/${wish.id}/reserve`)
    expect([await look(), updatedAt()]).toEqual(before)
    expect(JSON.stringify(before)).not.toContain('reservedBy')
    expect(notifyUser).not.toHaveBeenCalled()
    await asLuca.del(`/api/wishes/${wish.id}/reserve`)
    expect([await look(), updatedAt()]).toEqual(before)
  })

  it('cannot be told apart by what the owner gets back when changing the wish', async () => {
    const answers = async (reserved: boolean) => {
      const { asEma, asLuca, wish } = await setup()
      const accountId = await addAccount(asEma)
      const out: unknown[] = []
      const act = async (run: (id: number) => Response | Promise<Response>) => {
        const w = await addWish(asEma, { visibility: 'family' })
        if (reserved) await asLuca.post(`/api/wishes/${w.id}/reserve`)
        const res = await run(w.id)
        out.push([res.status, (await res.text()).replace(/"(createdAt|date)":"[^"]*"/g, '')])
      }
      const purchase = '11111111-1111-4111-8111-111111111111'
      await act((id) => asEma.patch(`/api/wishes/${id}`, { visibility: 'private' }))
      await act((id) => asEma.patch(`/api/wishes/${id}`, { status: 'dropped' }))
      await act((id) => asEma.post(`/api/wishes/${id}/purchase`, { id: purchase, accountId, amount: 100, date: todayLocal() }))
      await act((id) => asEma.del(`/api/wishes/${id}`))
      return [wish.id, out]
    }
    expect(await answers(true)).toEqual(await answers(false))
  })

  it.each([
    ['bought', (as: Client, id: number, accountId: number) => as.post(`/api/wishes/${id}/purchase`, { id: crypto.randomUUID(), accountId, amount: 100, date: todayLocal() })],
    ['bought', (as: Client, id: number) => as.patch(`/api/wishes/${id}`, { status: 'bought' })],
    ['dropped', (as: Client, id: number) => as.patch(`/api/wishes/${id}`, { status: 'dropped' })],
    ['private', (as: Client, id: number) => as.patch(`/api/wishes/${id}`, { visibility: 'private', name: 'Nome segreto' })],
    ['deleted', (as: Client, id: number) => as.del(`/api/wishes/${id}`)],
  ])('tells who reserved it when the wish is %s', async (reason, act) => {
    const { asEma, asLuca, luca, wish, notifyUser, reservations } = await setup()
    const accountId = await addAccount(asEma)
    await asLuca.post(`/api/wishes/${wish.id}/reserve`)
    expect((await act(asEma, wish.id, accountId)).ok).toBe(true)
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser.mock.calls[0]![0]).toBe(luca.id)
    expect(notifyUser.mock.calls[0]![1].title).toContain('Orologio')

    const [notice] = await reservations(asLuca)
    expect(notice).toMatchObject({ wishId: null, wishName: 'Orologio', closedReason: reason, owner: { name: 'Ema' } })
    expect((await asEma.del(`/api/wishes/reservations/${notice!.id}`)).status).toBe(404)
    expect((await asLuca.del(`/api/wishes/reservations/${notice!.id}`)).status).toBe(200)
    expect(await reservations(asLuca)).toEqual([])
  })

  it('stay open when only a part is bought or the wish is paused', async () => {
    const { asEma, asLuca, wish, notifyUser, reservations } = await setup()
    const accountId = await addAccount(asEma)
    await asEma.post(`/api/wishes/${wish.id}/parts`, { name: 'Cinturino' })
    await asLuca.post(`/api/wishes/${wish.id}/reserve`)
    await asEma.patch(`/api/wishes/${wish.id}`, { status: 'paused' })
    expect(notifyUser).not.toHaveBeenCalled()
    await asEma.post(`/api/wishes/${wish.id}/purchase`, { id: crypto.randomUUID(), accountId, amount: 100, date: todayLocal(), partIds: [wish.parts[0]!.id] })
    expect(notifyUser.mock.calls[0]![1].title).toContain('una parte')
    expect(await reservations(asLuca)).toEqual([expect.objectContaining({ closedReason: null })])
  })

  it('are a 404 on private wishes', async () => {
    const { asEma, asLuca } = await setup()
    const secret = await addWish(asEma)
    expect((await asLuca.post(`/api/wishes/${secret.id}/reserve`)).status).toBe(404)
  })
})
