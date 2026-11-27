import { describe, expect, it } from 'vitest'
import { family } from './helpers.ts'

describe('categories', () => {
  it('belong to one user', async () => {
    const { asEma, asLuca } = await family()
    const created = await asEma.post('/api/categories', { name: 'Palestra', kind: 'expense' })
    expect(created.status).toBe(201)
    const cat = (await created.json()) as { id: number }

    const lucas = (await (await asLuca.get('/api/categories')).json()) as { id: number; name: string }[]
    expect(lucas.find((c) => c.id === cat.id)).toBeUndefined()
    expect((await asLuca.patch(`/api/categories/${cat.id}`, { name: 'mia' })).status).toBe(404)

    const ok = await asEma.patch(`/api/categories/${cat.id}`, { name: 'Sport' })
    expect(((await ok.json()) as { name: string }).name).toBe('Sport')
  })
})
