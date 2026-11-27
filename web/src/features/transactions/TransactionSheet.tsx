import { Trash2 } from 'lucide-react'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import { useDeleteTransaction, type Transaction } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Sheet } from '../../ui/Sheet.tsx'

export function TransactionSheet({ tx, onClose }: { tx: Transaction | null; onClose: () => void }) {
  const t = useT()
  const f = useFormat()
  const del = useDeleteTransaction()
  return (
    <Sheet
      open={!!tx}
      onOpenChange={(o) => !o && onClose()}
      title={tx ? t(tx.kind === 'income' ? 'tx.income' : tx.kind === 'expense' ? 'tx.expense' : 'tx.transfer') : ''}
    >
      {tx ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="num" style={{ fontSize: 'var(--text-3xl)', fontWeight: 600, letterSpacing: '-0.03em' }}>
            {f.money(tx.amount)}
          </div>
          <p className="muted">
            {f.day(tx.date)}
            {tx.note ? ` · ${tx.note}` : ''}
          </p>
          <Button
            variant="danger"
            loading={del.isPending}
            onClick={async () => {
              await del.mutateAsync(tx.id)
              onClose()
            }}
          >
            <Trash2 size={15} />
            {t('tx.delete')}
          </Button>
        </div>
      ) : null}
    </Sheet>
  )
}
