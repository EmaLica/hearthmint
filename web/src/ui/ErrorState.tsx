import { useT } from '../lib/i18n/index.ts'
import { Button } from './Button.tsx'
import s from './ErrorState.module.css'

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  const t = useT()
  return (
    <div className={s.box} role="alert">
      <p>{t('common.error')}</p>
      <Button onClick={onRetry}>{t('common.retry')}</Button>
    </div>
  )
}
