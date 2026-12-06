import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useT } from '../../lib/i18n/index.ts'
import { useGoals } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { PersonalHeader } from '../PersonalHeader.tsx'
import { GoalList } from './GoalList.tsx'
import s from '../family/family.module.css'

export function PersonalGoalsPage() {
  const t = useT()
  const goals = useGoals('personal')
  const [adding, setAdding] = useState(false)

  return (
    <>
      <PersonalHeader />
      <div className={s.toolbar}>
        <span className={s.label}>{t('goal.personalTitle')}</span>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus size={14} />
          {t('goal.new')}
        </Button>
      </div>
      <GoalList goals={goals.data ?? []} adding={adding} scope="personal" onAddClose={() => setAdding(false)} />
      {goals.isSuccess && !goals.data.length ? <p className={s.empty}>{t('goal.personalNone')}</p> : null}
    </>
  )
}
