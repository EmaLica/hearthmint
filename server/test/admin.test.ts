import { describe, expect, it } from 'vitest'
import { client, family } from './helpers.ts'

type Invite = { id: number; name: string; status: string; username: string | null }

describe('admin family page', () => {
  it('is admin only', async () => {
    const { asLuca } = await family()
    expect((await asLuca.get('/api/admin/members')).status).toBe(403)
    expect((await asLuca.get('/api/admin/invites')).status).toBe(403)
  })

  it('lists members without any money data', async () => {
    const { asEma } = await family()
    const members = (await (await asEma.get('/api/admin/members')).json()) as Record<string, unknown>[]
    expect(members.map((m) => m.username)).toEqual(['ema', 'luca'])
    expect(Object.keys(members[0]!).sort()).toEqual(['color', 'createdAt', 'id', 'lastSeenAt', 'name', 'role', 'username'])
  })

  it('shows invite status and can regenerate or cancel', async () => {
    const { app, asEma } = await family()
    await asEma.post('/api/invites', { name: 'Sara', role: 'member' })
    let invites = (await (await asEma.get('/api/admin/invites')).json()) as Invite[]
    expect(invites.map((i) => [i.name, i.status, i.username])).toEqual([
      ['Luca', 'accepted', 'luca'],
      ['Sara', 'pending', null],
    ])

    const sara = invites.find((i) => i.name === 'Sara')!
    const regen = (await (await asEma.post(`/api/admin/invites/${sara.id}/regenerate`)).json()) as { url: string }
    const fresh = regen.url.split('/').pop()!
    expect((await client(app).get(`/api/invites/${fresh}`)).status).toBe(200)

    invites = (await (await asEma.get('/api/admin/invites')).json()) as Invite[]
    expect(invites.filter((i) => i.name === 'Sara').map((i) => i.status)).toEqual(['cancelled', 'pending'])

    const newest = invites.filter((i) => i.name === 'Sara').at(-1)!
    expect((await asEma.del(`/api/admin/invites/${newest.id}`)).status).toBe(200)
    expect((await client(app).get(`/api/invites/${fresh}`)).status).toBe(404)
  })

  it('cannot cancel an accepted invite', async () => {
    const { asEma } = await family()
    const invites = (await (await asEma.get('/api/admin/invites')).json()) as Invite[]
    expect((await asEma.del(`/api/admin/invites/${invites[0]!.id}`)).status).toBe(409)
  })
})
