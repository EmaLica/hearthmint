import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { parseAmount } from '@hearthmint/shared'
import type { Me } from '../../lib/api.ts'
import { api } from '../../lib/api.ts'
import { useFormat } from '../../lib/format.ts'
import { useT, type Key } from '../../lib/i18n/index.ts'
import { useMembers, useRefreshFamily, useRequests, type MoneyRequest } from '../../lib/queries.ts'
import { Card } from '../../ui/Card.tsx'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { FamilyHeader } from './FamilyHeader.tsx'
import { AccountSelect, AmountField } from './AccountSelect.tsx'
import s from './family.module.css'

export function NewRequest({
  me,
  open,
  onOpenChange,
  initial,
}: {
  me: Me
  open: boolean
  onOpenChange: (o: boolean) => void
  initial?: { amount: string; reason: string }
}) {
  const t = useT()
  const members = useMembers()
  const refresh = useRefreshFamily()
  const others = (members.data ?? []).filter((m) => m.id !== me.user.id)
  const [toUserId, setToUserId] = useState<number | null>(null)
  const [amount, setAmount] = useState(initial?.amount ?? '')
  const [reason, setReason] = useState(initial?.reason ?? '')
  const [accountId, setAccountId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const cents = parseAmount(amount, t.locale)
    const to = toUserId ?? others[0]?.id
    if (!to || !cents || !reason.trim() || !accountId) return setError(t('errors.required'))
    setBusy(true)
    try {
      await api('/api/requests', { json: { toUserId: to, amount: cents, reason: reason.trim(), toAccountId: accountId } })
      await refresh()
      setAmount('')
      setReason('')
      setError(null)
      onOpenChange(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('req.new')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <label className={s.selectField}>
          <span>{t('req.to')}</span>
          <select className={s.select} value={toUserId ?? others[0]?.id ?? ''} onChange={(e) => setToUserId(Number(e.target.value))}>
            {others.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <AmountField label={t('req.amount')} value={amount} onChange={setAmount} />
        <Field label={t('req.reason')} placeholder={t('req.reasonPlaceholder')} value={reason} onChange={(e) => setReason(e.target.value)} error={error} />
        <AccountSelect label={t('req.into')} value={accountId} onChange={setAccountId} personalOnly />
        <p className={s.sub}>{t('req.private')}</p>
        <Button variant="primary" size="lg" block loading={busy}>
          {t('req.new')}
        </Button>
      </form>
    </Sheet>
  )
}

function Approve({ request, onClose }: { request: MoneyRequest | null; onClose: () => void }) {
  const t = useT()
  const f = useFormat()
  const refresh = useRefreshFamily()
  const [accountId, setAccountId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <Sheet
      open={!!request}
      onOpenChange={(o) => !o && onClose()}
      title={request ? t('req.approveTitle', { amount: f.money(request.amount), name: request.fromUser.name }) : ''}
    >
      <div className={s.form}>
        <p className="muted">{request?.reason}</p>
        <AccountSelect label={t('req.payFrom')} value={accountId} onChange={setAccountId} personalOnly />
        <Button
          variant="primary"
          size="lg"
          block
          loading={busy}
          onClick={async () => {
            if (!request || !accountId) return
            setBusy(true)
            try {
              await api(`/api/requests/${request.id}/approve`, { json: { fromAccountId: accountId } })
              await refresh()
              onClose()
            } finally {
              setBusy(false)
            }
          }}
        >
          {t('req.approve')}
        </Button>
      </div>
    </Sheet>
  )
}

function Row({ r, who, children }: { r: MoneyRequest; who: MoneyRequest['fromUser']; children?: React.ReactNode }) {
  const t = useT()
  const f = useFormat()
  const tone = r.status === 'pending' ? s.soon : r.status === 'approved' ? s.ok : ''
  return (
    <li>
      <span className={s.dot} style={{ background: who.color }}>
        {who.name.slice(0, 1)}
      </span>
      <span className={s.main}>
        <strong>{r.reason}</strong>
        <span>
          {who.name} · {f.day(r.createdAt.slice(0, 10))}
        </span>
      </span>
      <span className={s.right}>
        <span className={`num ${s.amount}`}>{f.money(r.amount)}</span>
        <span className={`${s.pill} ${tone}`}>{t(`req.status.${r.status}` as Key)}</span>
      </span>
      {children ? <span className={s.actions}>{children}</span> : null}
    </li>
  )
}

export function RequestsPage({ me }: { me: Me }) {
  const t = useT()
  const requests = useRequests()
  const refresh = useRefreshFamily()
  const [adding, setAdding] = useState(false)
  const [approving, setApproving] = useState<MoneyRequest | null>(null)
  const act = async (path: string) => {
    await api(path, { method: 'POST' })
    await refresh()
  }

  return (
    <>
      <FamilyHeader />
      <div className={s.toolbar}>
        <span className={s.sub}>{t('req.private')}</span>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus size={14} />
          {t('req.new')}
        </Button>
      </div>
      <div className={s.grid}>
        <Card title={t('req.received')} className={s.span6}>
          <ul className={s.list}>
            {(requests.data?.received ?? []).map((r) => (
              <Row key={r.id} r={r} who={r.fromUser}>
                {r.status === 'pending' ? (
                  <>
                    <Button size="sm" variant="primary" onClick={() => setApproving(r)}>
                      {t('req.approve')}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => act(`/api/requests/${r.id}/decline`)}>
                      {t('req.decline')}
                    </Button>
                  </>
                ) : null}
              </Row>
            ))}
          </ul>
          {requests.isSuccess && !requests.data.received.length ? <p className="muted">{t('req.none')}</p> : null}
        </Card>
        <Card title={t('req.sent')} className={s.span6}>
          <ul className={s.list}>
            {(requests.data?.sent ?? []).map((r) => (
              <Row key={r.id} r={r} who={r.toUser}>
                {r.status === 'pending' ? (
                  <Button size="sm" variant="ghost" onClick={() => act(`/api/requests/${r.id}/cancel`)}>
                    {t('req.cancel')}
                  </Button>
                ) : null}
              </Row>
            ))}
          </ul>
          {requests.isSuccess && !requests.data.sent.length ? <p className="muted">{t('req.none')}</p> : null}
        </Card>
      </div>
      <NewRequest me={me} open={adding} onOpenChange={setAdding} />
      <Approve request={approving} onClose={() => setApproving(null)} />
    </>
  )
}
