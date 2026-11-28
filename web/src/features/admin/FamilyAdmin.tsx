import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link2, RotateCcw, UserPlus, X } from 'lucide-react'
import { api, type Me } from '../../lib/api.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { Card } from '../../ui/Card.tsx'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { CopyButton } from '../onboarding/Onboarding.tsx'
import s from './FamilyAdmin.module.css'

type Member = { id: number; name: string; username: string; role: string; color: string; lastSeenAt: string | null }
type Invite = {
  id: number
  name: string
  status: 'pending' | 'accepted' | 'expired' | 'cancelled'
  expiresAt: string
  usedAt: string | null
  username: string | null
}

function useRelative() {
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

export function FamilyAdmin({ me }: { me: Me }) {
  const t = useT()
  const rel = useRelative()
  const qc = useQueryClient()
  const members = useQuery({ queryKey: ['admin', 'members'], queryFn: () => api<Member[]>('/api/admin/members') })
  const invites = useQuery({ queryKey: ['admin', 'invites'], queryFn: () => api<Invite[]>('/api/admin/invites') })
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState<{ name: string; url: string } | null>(null)
  const [showOld, setShowOld] = useState(false)

  const reload = () => qc.invalidateQueries({ queryKey: ['admin'] })

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try {
      const res = await api<{ url: string }>('/api/invites', { json: { name: name.trim(), role: 'member' } })
      setLink({ name: name.trim(), url: location.origin + res.url })
      setName('')
      await reload()
    } finally {
      setBusy(false)
    }
  }

  async function regenerate(i: Invite) {
    const res = await api<{ url: string }>(`/api/admin/invites/${i.id}/regenerate`, { method: 'POST' })
    setLink({ name: i.name, url: location.origin + res.url })
    await reload()
  }

  async function cancel(i: Invite) {
    await api(`/api/admin/invites/${i.id}`, { method: 'DELETE' })
    if (link?.name === i.name) setLink(null)
    await reload()
  }

  const list = (invites.data ?? []).filter((i) => showOld || i.status === 'pending' || i.status === 'accepted').reverse()

  return (
    <div className={s.page}>
      <header className={s.head}>
        <h1>{t('admin.title')}</h1>
        <p>{t('admin.privacy')}</p>
      </header>

      <Card title={t('admin.members')}>
        <ul className={s.list}>
          {(members.data ?? []).map((m) => (
            <li key={m.id}>
              <span className={s.avatar} style={{ background: m.color }}>
                {m.name.slice(0, 1).toUpperCase()}
              </span>
              <span className={s.main}>
                <strong>
                  {m.name}
                  {m.id === me.user.id ? <em>{t('admin.you')}</em> : null}
                </strong>
                <span>@{m.username}</span>
              </span>
              <span className={s.meta}>
                {m.lastSeenAt ? t('admin.lastSeen', { when: rel(m.lastSeenAt) }) : t('admin.never')}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card title={t('admin.invites')}>
        <form className={s.form} onSubmit={create}>
          <Field label={t('admin.name')} value={name} onChange={(e) => setName(e.target.value)} className={s.grow} />
          <Button variant="primary" size="lg" loading={busy} disabled={!name.trim()}>
            <UserPlus size={16} />
            {t('admin.create')}
          </Button>
        </form>

        {link ? (
          <div className={s.link}>
            <p>{t('admin.linkReady', { name: link.name })}</p>
            <div className={s.linkRow}>
              <code>{link.url}</code>
              <CopyButton text={link.url} />
            </div>
          </div>
        ) : null}

        <ul className={s.list}>
          {list.map((i) => (
            <li key={i.id}>
              <span className={s.icon}>
                <Link2 size={16} />
              </span>
              <span className={s.main}>
                <strong>{i.name}</strong>
                <span>
                  {i.status === 'accepted'
                    ? `@${i.username} · ${rel(i.usedAt!)}`
                    : i.status === 'pending'
                      ? t('admin.expires', { when: rel(i.expiresAt) })
                      : ''}
                </span>
              </span>
              <span className={`${s.badge} ${s[i.status]}`}>{t(`admin.status.${i.status}` as Key)}</span>
              {i.status === 'pending' || i.status === 'expired' ? (
                <span className={s.actions}>
                  <Button size="sm" variant="ghost" onClick={() => regenerate(i)}>
                    <RotateCcw size={14} />
                    {t('admin.regenerate')}
                  </Button>
                  {i.status === 'pending' ? (
                    <Button size="sm" variant="ghost" aria-label={t('admin.cancel')} onClick={() => cancel(i)}>
                      <X size={14} />
                    </Button>
                  ) : null}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {!list.length ? <p className="muted">{t('admin.noInvites')}</p> : null}
        <label className={s.toggle}>
          <input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} />
          {t('admin.showOld')}
        </label>
      </Card>
    </div>
  )
}
