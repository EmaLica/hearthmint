import type { TransactionInput } from '@hearthmint/shared'

const DB = 'hearthmint'
const OUTBOX = 'outbox'
const CONFLICTS = 'conflicts'

let dbPromise: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore(OUTBOX, { keyPath: 'id' })
      req.result.createObjectStore(CONFLICTS, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(store, mode).objectStore(store))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export const enqueue = (tx: TransactionInput) => run(OUTBOX, 'readwrite', (s) => s.put(tx)).then(() => {})
export const pending = () => run<TransactionInput[]>(OUTBOX, 'readonly', (s) => s.getAll())
export const conflicts = () => run<TransactionInput[]>(CONFLICTS, 'readonly', (s) => s.getAll())

export async function clearOutbox() {
  await run(OUTBOX, 'readwrite', (s) => s.clear())
  await run(CONFLICTS, 'readwrite', (s) => s.clear())
}

// 4xx tranne 401 non si risolvono riprovando: li metto da parte
const permanent = (err: unknown) => {
  const status = (err as { status?: number }).status
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 401 && status !== 429
}

let flushing: Promise<{ sent: number; failed: number }> | null = null

export function flush(send: (tx: TransactionInput) => Promise<unknown>) {
  flushing ??= (async () => {
    let sent = 0
    let failed = 0
    for (const tx of await pending()) {
      try {
        await send(tx)
        await run(OUTBOX, 'readwrite', (s) => s.delete(tx.id))
        sent++
      } catch (err) {
        if (permanent(err)) {
          await run(CONFLICTS, 'readwrite', (s) => s.put(tx))
          await run(OUTBOX, 'readwrite', (s) => s.delete(tx.id))
        } else {
          failed++
        }
      }
    }
    return { sent, failed }
  })().finally(() => {
    flushing = null
  })
  return flushing
}

export async function bindOutboxToUser(userId: number) {
  const owner = localStorage.getItem('hm.outboxUser')
  if (owner && owner !== String(userId)) await clearOutbox()
  localStorage.setItem('hm.outboxUser', String(userId))
}

export async function discardConflicts() {
  await run(CONFLICTS, 'readwrite', (s) => s.clear())
}
