import { clearOutbox } from '../features/quick-add/outbox.ts'

export { isCacheableApi } from './api-cache.ts'

// su un telefono o tablet condiviso non deve restare niente della persona precedente
export async function forgetLocalData() {
  if (typeof caches !== 'undefined') await caches.delete('api').catch(() => false)
  await clearOutbox()
  localStorage.removeItem('hm.outboxUser')
  localStorage.removeItem('hm.lastAccount')
}
