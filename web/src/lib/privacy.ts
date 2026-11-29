import { clearOutbox } from '../features/quick-add/outbox.ts'

export { isCacheableApi } from './api-cache.ts'

// su un telefono o tablet condiviso non deve restare niente della persona precedente
export async function forgetLocalData() {
  if (typeof caches !== 'undefined') await caches.delete('api').catch(() => false)
  await clearOutbox()
  // la notifica successiva fallirà con 410 e il server cancellerà la sottoscrizione
  const reg = await navigator.serviceWorker?.getRegistration?.().catch(() => undefined)
  const sub = await reg?.pushManager?.getSubscription().catch(() => null)
  await sub?.unsubscribe().catch(() => false)
  localStorage.removeItem('hm.outboxUser')
  localStorage.removeItem('hm.lastAccount')
}
