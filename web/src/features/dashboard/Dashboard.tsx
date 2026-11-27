import type { Me } from '../../lib/api.ts'
import { useT } from '../../lib/i18n/index.ts'

export function Dashboard({ me }: { me: Me }) {
  const t = useT()
  return <h1>{t('dashboard.netWorth')} · {me.user.name}</h1>
}
