import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { isCacheableApi, forgetLocalData } from './privacy.ts'
import { bindOutboxToUser, enqueue, pending } from '../features/quick-add/outbox.ts'

describe('api cache rules', () => {
  it('never caches auth, setup or invites', () => {
    expect(isCacheableApi('/api/auth/me')).toBe(false)
    expect(isCacheableApi('/api/setup/status')).toBe(false)
    expect(isCacheableApi('/api/invites/abc')).toBe(false)
    expect(isCacheableApi('/api/summary')).toBe(true)
  })
})

describe('wishes in the api cache', () => {
  it('keeps my list but not pictures or what others shared', () => {
    expect(isCacheableApi('/api/wishes')).toBe(true)
    expect(isCacheableApi('/api/wishes/3/options/7/image')).toBe(false)
    expect(isCacheableApi('/api/wishes/family')).toBe(false)
    expect(isCacheableApi('/api/wishes/family/3')).toBe(false)
    expect(isCacheableApi('/api/wishes/reservations')).toBe(false)
  })
})

describe('local data on a shared device', () => {
  it('drops queued items when a different person signs in', async () => {
    await bindOutboxToUser(1)
    await enqueue({ id: 'x', kind: 'expense', amount: 100, accountId: 1, date: '2026-11-27' })
    await bindOutboxToUser(1)
    expect(await pending()).toHaveLength(1)
    await bindOutboxToUser(2)
    expect(await pending()).toHaveLength(0)
  })

  it('clears the api cache and the outbox', async () => {
    const del = vi.fn(async () => true)
    vi.stubGlobal('caches', { delete: del })
    const unsubscribe = vi.fn(async () => true)
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ unsubscribe }) } }) },
    })
    await enqueue({ id: 'y', kind: 'expense', amount: 100, accountId: 1, date: '2026-11-27' })
    await forgetLocalData()
    expect(del).toHaveBeenCalledWith('api')
    expect(unsubscribe).toHaveBeenCalled()
    expect(await pending()).toHaveLength(0)
    vi.unstubAllGlobals()
  })
})
