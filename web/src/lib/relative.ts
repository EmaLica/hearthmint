import { useT } from './i18n/index.ts'

export function useRelative() {
  const t = useT()
  const rtf = new Intl.RelativeTimeFormat(t.locale === 'it' ? 'it-IT' : 'en-GB', { numeric: 'auto' })
  return (iso: string) => {
    const diff = (Date.parse(iso) - Date.now()) / 1000
    const abs = Math.abs(diff)
    if (abs < 60) return rtf.format(Math.round(diff), 'second')
    if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute')
    if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour')
    return rtf.format(Math.round(diff / 86400), 'day')
  }
}
