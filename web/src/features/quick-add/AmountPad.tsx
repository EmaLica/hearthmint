import { Delete } from 'lucide-react'
import { useT } from '../../lib/i18n/index.ts'
import s from './QuickAdd.module.css'

export function applyKey(current: string, key: string, sep: string): string {
  if (key === 'back') return current.slice(0, -1)
  if (key === sep) {
    if (current.includes(sep)) return current
    return (current || '0') + sep
  }
  const [, dec = ''] = current.split(sep)
  if (current.includes(sep) && dec.length >= 2) return current
  if (current === '0') return key
  if (current.replace(sep, '').length >= 9) return current
  return current + key
}

export function AmountPad({ onKey, sep }: { onKey: (k: string) => void; sep: string }) {
  const t = useT()
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', sep, '0', 'back']
  return (
    <div className={s.pad}>
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          className={s.key}
          aria-label={k === 'back' ? t('quick.backspace') : k}
          onClick={() => onKey(k)}
        >
          {k === 'back' ? <Delete size={20} strokeWidth={1.75} /> : k}
        </button>
      ))}
    </div>
  )
}
