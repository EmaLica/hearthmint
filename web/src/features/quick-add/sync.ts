import { useCallback, useEffect, useState } from 'react'
import type { TransactionInput } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useInvalidateMoney } from '../../lib/queries.ts'
import { conflicts, discardConflicts, enqueue, flush, pending } from './outbox.ts'

export const sendTransaction = (tx: TransactionInput) => api('/api/transactions', { json: tx })

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export function useOutbox() {
  const refresh = useInvalidateMoney()
  const [count, setCount] = useState(0)
  const [stuck, setStuck] = useState(0)

  const update = useCallback(() => {
    pending().then((p) => setCount(p.length)).catch(() => {})
    conflicts().then((p) => setStuck(p.length)).catch(() => {})
  }, [])

  const sync = useCallback(async () => {
    const { sent } = await flush(sendTransaction)
    if (sent) await refresh()
    notify()
  }, [refresh])

  useEffect(() => {
    listeners.add(update)
    update()
    return () => {
      listeners.delete(update)
    }
  }, [update])

  const discard = useCallback(async () => {
    await discardConflicts()
    notify()
  }, [])

  return { count, stuck, sync, discard }
}

// salva prima in locale, poi prova a inviare: se la rete non c'è resta in coda
export async function saveTransaction(tx: TransactionInput, refresh: () => Promise<unknown>) {
  await enqueue(tx)
  notify()
  const { sent } = await flush(sendTransaction)
  notify()
  if (sent) await refresh()
  return (await pending()).some((p) => p.id === tx.id) ? 'queued' : 'sent'
}

export function useBackgroundSync() {
  const { count, stuck, sync, discard } = useOutbox()
  useEffect(() => {
    sync()
    const onOnline = () => sync()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [sync])
  useEffect(() => {
    if (!count) return
    const id = setInterval(sync, 30_000)
    return () => clearInterval(id)
  }, [count, sync])
  return { waiting: count, stuck, discard }
}
