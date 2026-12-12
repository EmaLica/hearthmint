import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useSharedWealth } from '../../lib/queries.ts'
import { Card } from '../../ui/Card.tsx'
import s from './family.module.css'

// compare solo se almeno un altro membro ha scelto di condividere
export function SharedWealth({ className }: { className?: string }) {
  const t = useT()
  const f = useFormat()
  const shared = useSharedWealth()
  if (!shared.data?.length) return null

  return (
    <Card title={t('sharing.familyTitle')} className={className}>
      <ul className={s.list}>
        {shared.data.map((m) => (
          <li key={m.user.id} className={s.sharedRow}>
            <details className={s.sharedDetails}>
              <summary>
                <i className={s.dot} style={{ background: m.user.color }} aria-hidden>
                  {m.user.name.slice(0, 1).toUpperCase()}
                </i>
                <span className={s.main}>
                  <strong>{m.user.name}</strong>
                  <span>{t(m.mode === 'total' ? 'sharing.totalOnly' : 'sharing.withDetail')}</span>
                </span>
                <span className={`num ${s.amount}`}>{f.money(m.total)}</span>
              </summary>
              {m.mode === 'detail' ? (
                <ul className={s.sharedLines}>
                  {m.accounts?.map((a) => (
                    <li key={a.name}>
                      <span>{a.name}</span>
                      <span className="num">{f.money(a.balance)}</span>
                    </li>
                  ))}
                  {m.goals ? (
                    <li>
                      <span>{t('wealth.partGoals')}</span>
                      <span className="num">{f.money(m.goals)}</span>
                    </li>
                  ) : null}
                  {m.assets?.map((a) => (
                    <li key={a.name}>
                      <span>
                        {a.name} <em>{t(`wealth.kind.${a.kind}` as Key)}</em>
                      </span>
                      <span className="num">{f.money(a.debt ? -a.value : a.value)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </details>
          </li>
        ))}
      </ul>
    </Card>
  )
}
