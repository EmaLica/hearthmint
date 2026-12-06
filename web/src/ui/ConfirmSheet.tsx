import { useT } from '../lib/i18n/index.ts'
import { Button } from './Button.tsx'
import { Sheet } from './Sheet.tsx'
import s from './ConfirmSheet.module.css'

export function ConfirmSheet({
  open,
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  body?: string
  confirmLabel: string
  busy?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  const t = useT()
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title={title}>
      <div className={s.body}>
        {body ? <p>{body}</p> : null}
        <div className={s.actions}>
          <Button variant="danger" size="lg" block loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
          <Button variant="ghost" size="lg" block disabled={busy} onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
