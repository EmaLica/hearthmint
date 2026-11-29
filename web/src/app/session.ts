import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError, type Me } from '../lib/api.ts'
import { forgetLocalData } from '../lib/privacy.ts'
import { disablePush } from '../lib/push.ts'
import { bindOutboxToUser } from '../features/quick-add/outbox.ts'

export function useSetupStatus() {
  return useQuery({
    queryKey: ['setup'],
    queryFn: () => api<{ needsSetup: boolean }>('/api/setup/status'),
    staleTime: Infinity,
  })
}

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        const me = await api<Me>('/api/auth/me')
        await bindOutboxToUser(me.user.id)
        return me
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await forgetLocalData()
          return null
        }
        throw err
      }
    },
    staleTime: 60_000,
  })
}

export function useSessionActions() {
  const qc = useQueryClient()
  return {
    refresh: async () => {
      qc.setQueryData(['setup'], { needsSetup: false })
      await qc.invalidateQueries({ queryKey: ['me'] })
    },
    logout: async () => {
      await disablePush().catch(() => {})
      await api('/api/auth/logout', { method: 'POST' }).catch(() => {})
      await forgetLocalData()
      qc.clear()
      location.assign('/login')
    },
  }
}
