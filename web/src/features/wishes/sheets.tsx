import { useState, type FormEvent } from 'react'
import { wishPriorities, type WishPriority, type WishVisibility } from '@hearthmint/shared'
import { api } from '../../lib/api.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useRefreshWishes, type Wish, type WishOption, type WishPart } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { Field, Segmented } from '../../ui/Field.tsx'
import { Select } from '../../ui/Select.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { draftOf, readDraft } from './draft.ts'
import { uploadImage } from './image.ts'
import { OptionFields, TextArea } from './OptionFields.tsx'
import s from './Wishes.module.css'

export function PrioritySelect({ value, onChange }: { value: WishPriority; onChange: (p: WishPriority) => void }) {
  const t = useT()
  return (
    <Select label={t('wish.priority')} value={value} onChange={(e) => onChange(e.target.value as WishPriority)}>
      {wishPriorities.map((p) => (
        <option key={p} value={p}>
          {t(`wish.priority.${p}` as Key)}
        </option>
      ))}
    </Select>
  )
}

function VisibilityField({ value, onChange }: { value: WishVisibility; onChange: (v: WishVisibility) => void }) {
  const t = useT()
  return (
    <div className={s.withHint}>
      <Segmented
        label={t('wish.visibility')}
        value={value}
        onChange={onChange}
        options={[
          { value: 'private', label: t('wish.visibility.private') },
          { value: 'family', label: t('wish.visibility.family') },
        ]}
      />
      {value === 'family' ? <p className={s.sub}>{t('wish.visibilityHint')}</p> : null}
    </div>
  )
}

export function NewWishSheet({
  link = '',
  title = '',
  onClose,
  onSaved,
}: {
  link?: string
  title?: string
  onClose: () => void
  onSaved?: (wish: Wish) => void
}) {
  const t = useT()
  const refresh = useRefreshWishes()
  const [draft, setDraft] = useState(() => ({ ...draftOf(), url: link, title }))
  const [priority, setPriority] = useState<WishPriority>('medium')
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [visibility, setVisibility] = useState<WishVisibility>('private')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<Wish | null>(null)

  function finish(wish: Wish) {
    onClose()
    onSaved?.(wish)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saved) return finish(saved)
    const read = readDraft(draft, t.locale)
    if (!read.input) return setError(t(read.error))
    if (!read.input.title) return setError(t('errors.required'))
    setBusy(true)
    setError(null)
    try {
      const { title: name, ...option } = read.input
      let wish = await api<Wish>('/api/wishes', {
        json: { name, priority, visibility, note: note.trim() || null, dueDate: dueDate || null, option },
      })
      let failed = false
      if (draft.image) {
        const optionId = wish.parts[0]!.options[0]!.id
        await uploadImage(wish.id, optionId, draft.image).then((w) => (wish = w), () => (failed = true))
      }
      await refresh()
      if (!failed) return finish(wish)
      setSaved(wish)
      setError(t('wish.imageFailed'))
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t('wish.new')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <OptionFields draft={draft} setDraft={setDraft} titleLabel={t('wish.name')}>
          <div className={s.two}>
            <PrioritySelect value={priority} onChange={setPriority} />
            <Field label={t('wish.due')} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <TextArea label={t('wish.note')} value={note} onChange={setNote} />
          <VisibilityField value={visibility} onChange={setVisibility} />
        </OptionFields>
        {error ? <p className={s.error} role="alert">{error}</p> : null}
        <Button variant="primary" size="lg" block loading={busy}>
          {t(saved ? 'common.close' : 'common.save')}
        </Button>
      </form>
    </Sheet>
  )
}

export function OptionSheet({
  wish,
  part,
  option,
  readNow,
  onClose,
}: {
  wish: Wish
  part: WishPart
  option?: WishOption
  readNow?: boolean
  onClose: () => void
}) {
  const t = useT()
  const refresh = useRefreshWishes()
  const [draft, setDraft] = useState(() => draftOf(option))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedId, setSavedId] = useState(option?.id)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const read = readDraft(draft, t.locale)
    if (!read.input) return setError(t(read.error))
    if (!read.input.title) return setError(t('errors.required'))
    setBusy(true)
    setError(null)
    try {
      let optionId = savedId
      if (optionId) {
        await api(`/api/wishes/${wish.id}/options/${optionId}`, { method: 'PATCH', json: read.input })
      } else {
        const res = await api<{ optionId: number }>(`/api/wishes/${wish.id}/parts/${part.id}/options`, { json: read.input })
        optionId = res.optionId
        setSavedId(optionId)
      }
      if (draft.image) {
        try {
          await uploadImage(wish.id, optionId, draft.image)
        } catch {
          await refresh()
          return setError(t('wish.imageFailed'))
        }
      } else if (draft.image === null && option?.image) {
        await api(`/api/wishes/${wish.id}/options/${optionId}/image`, { method: 'DELETE' })
      }
      await refresh()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t(readNow ? 'wish.refreshPrice' : option ? 'wish.editOption' : 'wish.addOption')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <OptionFields draft={draft} setDraft={setDraft} titleLabel={t('wish.optionName')} currentImage={option?.image} readNow={readNow} />
        {error ? <p className={s.error} role="alert">{error}</p> : null}
        <Button variant="primary" size="lg" block loading={busy}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}

export function EditWishSheet({ wish, onClose }: { wish: Wish; onClose: () => void }) {
  const t = useT()
  const refresh = useRefreshWishes()
  const [name, setName] = useState(wish.name)
  const [note, setNote] = useState(wish.note ?? '')
  const [visibility, setVisibility] = useState(wish.visibility)
  const [priority, setPriority] = useState(wish.priority)
  const [dueDate, setDueDate] = useState(wish.dueDate ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError(t('errors.required'))
    setBusy(true)
    try {
      await api(`/api/wishes/${wish.id}`, {
        method: 'PATCH',
        json: { name: name.trim(), note: note.trim() || null, priority, dueDate: dueDate || null, visibility },
      })
      await refresh()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t('wish.edit')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <Field label={t('wish.name')} value={name} maxLength={120} error={error} onChange={(e) => setName(e.target.value)} />
        <div className={s.two}>
          <PrioritySelect value={priority} onChange={setPriority} />
          <Field label={t('wish.due')} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <TextArea label={t('wish.note')} value={note} onChange={setNote} />
        <VisibilityField value={visibility} onChange={setVisibility} />
        <Button variant="primary" size="lg" block loading={busy}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}

// alla prima divisione bisogna dare un nome anche alla parte che finora era nascosta
export function PartSheet({ wish, part, onClose }: { wish: Wish; part?: WishPart; onClose: () => void }) {
  const t = useT()
  const refresh = useRefreshWishes()
  const unnamed = part ? undefined : wish.parts.find((p) => !p.name)
  const [first, setFirst] = useState('')
  const [name, setName] = useState(part?.name ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || (unnamed && !first.trim())) return setError(t('errors.required'))
    setBusy(true)
    try {
      const path = `/api/wishes/${wish.id}/parts`
      if (unnamed) await api(`${path}/${unnamed.id}`, { method: 'PATCH', json: { name: first.trim() } })
      if (part) await api(`${path}/${part.id}`, { method: 'PATCH', json: { name: name.trim() } })
      else await api(path, { json: { name: name.trim() } })
      await refresh()
      onClose()
    } catch {
      setError(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t(part ? 'wish.renamePart' : unnamed ? 'wish.addPart' : 'wish.addAnotherPart')}>
      <form className={s.form} onSubmit={submit} noValidate>
        {unnamed ? (
          <>
            <p className="muted">{t('wish.partHint')}</p>
            <Field label={t('wish.firstPart')} maxLength={80} value={first} onChange={(e) => setFirst(e.target.value)} />
          </>
        ) : null}
        <Field
          label={t(part ? 'wish.name' : 'wish.partName')}
          placeholder={t('wish.partPlaceholder')}
          maxLength={80}
          value={name}
          error={error}
          onChange={(e) => setName(e.target.value)}
        />
        <Button variant="primary" size="lg" block loading={busy}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}
