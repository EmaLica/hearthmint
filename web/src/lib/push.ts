import { api } from './api.ts'

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function toKey(base64: string) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

export async function currentSubscription() {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

export async function enablePush() {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return false
  const reg = await navigator.serviceWorker.ready
  const { key } = await api<{ key: string }>('/api/push/key')
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) })
  await api('/api/push/subscribe', { json: sub.toJSON() })
  return true
}

// lega la notifica alla sessione di adesso: chiudendo la sessione da un altro dispositivo spariscono insieme
export async function resumePush() {
  const sub = await currentSubscription()
  if (sub) await api('/api/push/subscribe', { json: sub.toJSON() })
  return !!sub
}

export async function disablePush() {
  const sub = await currentSubscription()
  if (!sub) return
  await api('/api/push/subscribe', { method: 'DELETE', json: { endpoint: sub.endpoint } })
  await sub.unsubscribe()
}
