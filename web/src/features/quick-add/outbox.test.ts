import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearOutbox, enqueue, flush, pending, conflicts } from './outbox.ts'
import type { TransactionInput } from '@hearthmint/shared'

const tx = (id: string): TransactionInput => ({
  id,
  kind: 'expense',
  amount: 1250,
  accountId: 1,
  date: '2026-11-27',
})

beforeEach(async () => {
  await clearOutbox()
})

describe('outbox', () => {
  it('keeps items until they are sent', async () => {
    await enqueue(tx('a'))
    const failed = await flush(async () => {
      throw new Error('offline')
    })
    expect(failed).toEqual({ sent: 0, failed: 1 })
    expect((await pending()).map((t) => t.id)).toEqual(['a'])

    const ok = await flush(async () => {})
    expect(ok).toEqual({ sent: 1, failed: 0 })
    expect(await pending()).toEqual([])
  })

  it('does not duplicate the same id', async () => {
    await enqueue(tx('a'))
    await enqueue(tx('a'))
    expect(await pending()).toHaveLength(1)
  })

  it('parks conflicts instead of retrying forever', async () => {
    await enqueue(tx('a'))
    await flush(async () => {
      throw Object.assign(new Error('conflict'), { status: 409 })
    })
    expect(await pending()).toEqual([])
    expect((await conflicts()).map((t) => t.id)).toEqual(['a'])
  })
})
