import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useT } from '../../lib/i18n/index.ts'
import { useGoals } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { GoalList } from '../goals/GoalList.tsx'
import { FamilyHeader } from './FamilyHeader.tsx'
import s from './family.module.css'

export function GoalsPage() {
  const t = useT()
  const goals = useGoals()
  const [adding, setAdding] = useState(false)

  return (
    <>
      <FamilyHeader />
      <div className={s.toolbar}>
        <span className={s.label}>{t('family.goals')}</span>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus size={14} />
          {t('goal.new')}
        </Button>
      </div>
      <GoalList goals={goals.data ?? []} adding={adding} scope="family" onAddClose={() => setAdding(false)} />
      {goals.isSuccess && !goals.data.length ? <p className={s.empty}>{t('goal.none')}</p> : null}
    </>
  )
}
