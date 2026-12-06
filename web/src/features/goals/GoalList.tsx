import { useState } from 'react'
import { api, ApiError } from '../../lib/api.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useRefreshFamily, type Goal } from '../../lib/queries.ts'
import { useMe } from '../../app/session.ts'
import { ConfirmSheet } from '../../ui/ConfirmSheet.tsx'
import { GoalCard } from './GoalCard.tsx'
import { GoalForm, MoveSheet } from './sheets.tsx'
import s from '../family/family.module.css'

type Action = { kind: 'contribute' | 'withdraw' | 'edit' | 'delete'; goal: Goal }

// griglia di obiettivi con i quattro dialoghi, uguale per quelli di famiglia e personali
export function GoalList({ goals, adding, scope, onAddClose }: { goals: Goal[]; adding: boolean; scope: Goal['scope']; onAddClose: () => void }) {
  const t = useT()
  const me = useMe().data?.user
  const refresh = useRefreshFamily()
  const [action, setAction] = useState<Action | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove(goal: Goal) {
    setBusy(true)
    try {
      await api(`/api/goals/${goal.id}`, { method: 'DELETE' })
      await refresh()
      setAction(null)
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'not_empty' ? t('goal.notEmpty') : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  const move = action && (action.kind === 'contribute' || action.kind === 'withdraw') ? { goal: action.goal, mode: action.kind } : null
  const deleting = action?.kind === 'delete' ? action.goal : null

  return (
    <>
      <div className={s.grid}>
        {goals.map((g) => (
          <GoalCard
            key={g.id}
            goal={g}
            className={s.span6}
            canManage={!!me && (g.createdBy === me.id || (g.scope === 'family' && me.role === 'admin'))}
            onContribute={() => setAction({ kind: 'contribute', goal: g })}
            onWithdraw={() => setAction({ kind: 'withdraw', goal: g })}
            onEdit={() => setAction({ kind: 'edit', goal: g })}
            onDelete={() => {
              setError(null)
              setAction({ kind: 'delete', goal: g })
            }}
          />
        ))}
      </div>
      {adding ? <GoalForm scope={scope} onClose={onAddClose} /> : null}
      {action?.kind === 'edit' ? <GoalForm scope={action.goal.scope} goal={action.goal} onClose={() => setAction(null)} /> : null}
      <MoveSheet goal={move?.goal ?? null} mode={move?.mode ?? 'contribute'} onClose={() => setAction(null)} />
      <ConfirmSheet
        open={!!deleting}
        title={deleting ? t('goal.deleteTitle', { name: deleting.name }) : ''}
        body={error ?? (deleting && deleting.saved > 0 ? t('goal.notEmpty') : t('goal.deleteBody'))}
        confirmLabel={t('common.delete')}
        busy={busy}
        onConfirm={() => deleting && remove(deleting)}
        onClose={() => setAction(null)}
      />
    </>
  )
}
