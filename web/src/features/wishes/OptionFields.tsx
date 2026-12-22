import { useEffect, useState, type ClipboardEvent, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { formatMoney, isWebLink } from '@hearthmint/shared'
import { api, ApiError } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT } from '../../lib/i18n/index.ts'
import type { LinkPreview } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { MoneyField } from '../../ui/MoneyField.tsx'
import { cents, type OptionDraft } from './draft.ts'
import { downloadImage, shrinkImage } from './image.ts'
import s from './Wishes.module.css'

export function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className={s.area}>
      <span>{label}</span>
      <textarea rows={2} maxLength={1000} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function ImagePicker({
  current,
  image,
  onChange,
}: {
  current: string | null
  image: Blob | null | undefined
  onChange: (image: Blob | null) => void
}) {
  const t = useT()
  const [local, setLocal] = useState<string | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!image) return setLocal(null)
    const url = URL.createObjectURL(image)
    setLocal(url)
    return () => URL.revokeObjectURL(url)
  }, [image])

  const src = image === null ? null : (local ?? current)
  return (
    <div className={s.picker}>
      {src ? <img src={src} alt="" /> : null}
      <label className={s.pick}>
        <ImagePlus size={16} aria-hidden />
        {t('wish.addImage')}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="visually-hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              onChange(await shrinkImage(file))
              setError(false)
            } catch {
              setError(true)
            }
          }}
        />
      </label>
      {src ? (
        <Button type="button" size="sm" variant="ghost" aria-label={t('wish.removeImage')} onClick={() => onChange(null)}>
          <X size={14} />
        </Button>
      ) : null}
      {error ? <p className={s.error} role="alert">{t('wish.badImage')}</p> : null}
    </div>
  )
}

export function OptionFields({
  draft,
  setDraft,
  titleLabel,
  currentImage = null,
  readNow = false,
  children,
}: {
  draft: OptionDraft
  setDraft: Dispatch<SetStateAction<OptionDraft>>
  titleLabel: string
  currentImage?: string | null
  readNow?: boolean
  children?: ReactNode
}) {
  const t = useT()
  const f = useFormat()
  const [reading, setReading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const set = (patch: Partial<OptionDraft>) => setDraft((d) => ({ ...d, ...patch }))
  const text = (key: Exclude<keyof OptionDraft, 'image'>) => ({
    value: draft[key],
    onChange: (e: { target: { value: string } }) => set({ [key]: e.target.value }),
  })

  async function read(url: string) {
    if (!isWebLink(url)) return setMessage(t('wish.badLink'))
    setReading(true)
    setMessage(null)
    try {
      const found = await api<LinkPreview>('/api/wishes/preview', { json: { url } })
      const foreign = !!found.price && !!found.currency && found.currency !== f.currency
      setDraft((d) => ({
        ...d,
        title: d.title || (found.title ?? ''),
        shop: d.shop || (found.shop ?? ''),
        ...(found.price && !foreign ? { price: cents(found.price) } : {}),
        ...(foreign ? { originalAmount: cents(found.price), originalCurrency: found.currency! } : {}),
      }))
      if (foreign) {
        setMessage(t('wish.foreign', { amount: formatMoney(found.price!, found.currency!, t.locale), currency: f.currency }))
      } else {
        setMessage(t(found.title || found.price ? 'wish.found' : 'wish.foundNothing'))
      }
      if (found.image && !currentImage) {
        const image = await downloadImage(found.image).catch(() => null)
        if (image) setDraft((d) => (d.image === undefined ? { ...d, image } : d))
      }
    } catch (err) {
      const code = err instanceof ApiError ? err.code : ''
      setMessage(
        t(
          code === 'bad_url'
            ? 'wish.badLink'
            : code === 'refused'
              ? 'wish.previewRefused'
              : code === 'too_many_attempts'
                ? 'wish.previewLimit'
                : 'wish.previewFailed',
        ),
      )
    } finally {
      setReading(false)
    }
  }

  useEffect(() => {
    if (readNow) void read(draft.url)
  }, [])

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').trim()
    if (!isWebLink(pasted)) return
    e.preventDefault()
    set({ url: pasted })
    void read(pasted)
  }

  return (
    <>
      <div className={s.linkRow}>
        <Field label={t('wish.link')} type="url" inputMode="url" placeholder={t('wish.linkPlaceholder')} {...text('url')} onPaste={onPaste} />
        {draft.url ? (
          <Button type="button" loading={reading} onClick={() => read(draft.url.trim())}>
            {t('wish.read')}
          </Button>
        ) : null}
      </div>
      <p className={s.message} aria-live="polite" hidden={!reading && !message}>
        {reading ? t('wish.reading') : message}
      </p>
      <Field label={titleLabel} placeholder={t('wish.namePlaceholder')} maxLength={120} {...text('title')} />
      <MoneyField label={`${t('wish.price')} (${f.currency})`} {...text('price')} />
      <ImagePicker current={currentImage} image={draft.image} onChange={(image) => set({ image })} />
      <details className={s.more}>
        <summary>{t('wish.details')}</summary>
        <div className={s.moreBody}>
          {children}
          <MoneyField label={t('wish.target')} hint={t('wish.targetHint')} {...text('targetPrice')} />
          <Field label={t('wish.shop')} maxLength={80} {...text('shop')} />
          <div className={s.three}>
            <MoneyField label={t('wish.shipping')} {...text('shipping')} />
            <MoneyField label={t('wish.duties')} {...text('duties')} />
            <MoneyField label={t('wish.otherCosts')} {...text('otherCosts')} />
          </div>
          <div className={s.two}>
            <MoneyField label={t('wish.original')} {...text('originalAmount')} />
            <Field label={t('wish.currency')} placeholder="USD" maxLength={3} autoCapitalize="characters" {...text('originalCurrency')} />
          </div>
          <TextArea label={t('wish.pros')} value={draft.pros} onChange={(pros) => set({ pros })} />
          <TextArea label={t('wish.cons')} value={draft.cons} onChange={(cons) => set({ cons })} />
        </div>
      </details>
    </>
  )
}
