import { useState, type FormEvent } from 'react'
import { api, ApiError } from '../../lib/api.ts'
import { useT } from '../../lib/i18n/index.ts'
import { qr } from '../../lib/qr.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { CopyButton } from '../onboarding/Onboarding.tsx'
import { CodeField } from './CodeField.tsx'
import { ProofSheet } from './ProofSheet.tsx'
import s from './Security.module.css'

type Setup = { secret: string; uri: string }

function Qr({ text }: { text: string }) {
  const t = useT()
  const grid = qr(text)
  const size = grid.length + 8
  const path = grid.flatMap((row, r) => row.map((on, c) => (on ? `M${c + 4} ${r + 4}h1v1h-1z` : ''))).join('')
  return (
    <svg className={s.qr} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t('security.qr')} shapeRendering="crispEdges">
      <path d={`M0 0h${size}v${size}H0z`} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  )
}

function SetupSheet({ setup, onCodes, onClose }: { setup: Setup; onCodes: (codes: string[]) => void; onClose: () => void }) {
  const t = useT()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { codes } = await api<{ codes: string[] }>('/api/security/2fa/enable', { json: { code } })
      onCodes(codes)
    } catch (err) {
      setError(t(err instanceof ApiError && err.code === 'wrong_code' ? 'security.wrongCode' : 'common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t('security.twoFactor')}>
      <form className={s.form} onSubmit={submit} noValidate>
        <p className={s.sub}>{t('security.scan')}</p>
        <Qr text={setup.uri} />
        <a className={s.appLink} href={setup.uri}>
          {t('security.openApp')}
        </a>
        <p className={s.sub}>{t('security.manual')}</p>
        <div className={s.secret}>
          <code>{setup.secret.match(/.{4}/g)!.join(' ')}</code>
          <CopyButton text={setup.secret} />
        </div>
        <CodeField value={code} onChange={setCode} error={error} appOnly />
        <Button variant="primary" size="lg" block loading={busy} disabled={!code.trim()}>
          {t('security.confirm')}
        </Button>
      </form>
    </Sheet>
  )
}

function CodesSheet({ codes, onClose }: { codes: string[]; onClose: () => void }) {
  const t = useT()
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t('security.codesTitle')}>
      <div className={s.form}>
        <p className={s.sub}>{t('security.codesBody')}</p>
        <ul className={s.codes}>
          {codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <CopyButton text={codes.join('\n')} />
        <Button variant="primary" size="lg" block onClick={onClose}>
          {t('security.codesSaved')}
        </Button>
      </div>
    </Sheet>
  )
}

export function TwoFactorCard({ on, codesLeft, onChange }: { on: boolean; codesLeft: number; onChange: () => unknown }) {
  const t = useT()
  const [asking, setAsking] = useState<'on' | 'off' | 'codes' | null>(null)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const close = () => setAsking(null)

  return (
    <Card title={t('security.twoFactor')}>
      <p className={s.sub}>{on ? t('security.twoFactorOn', { n: codesLeft }) : t('security.twoFactorOff')}</p>
      <div className={s.actions}>
        {on ? (
          <>
            <Button size="sm" onClick={() => setAsking('codes')}>
              {t('security.newCodes')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAsking('off')}>
              {t('security.turnOff')}
            </Button>
          </>
        ) : (
          <Button size="sm" variant="primary" onClick={() => setAsking('on')}>
            {t('security.turnOn')}
          </Button>
        )}
      </div>

      {asking === 'on' ? (
        <ProofSheet
          title={t('security.twoFactor')}
          submitLabel={t('security.turnOn')}
          onSubmit={async (proof) => setSetup(await api<Setup>('/api/security/2fa/start', { json: proof }))}
          onClose={close}
        />
      ) : null}
      {asking === 'off' ? (
        <ProofSheet
          title={t('security.turnOff')}
          body={t('security.turnOffBody')}
          submitLabel={t('security.turnOff')}
          onSubmit={async (proof) => {
            await api('/api/security/2fa/disable', { json: proof })
            await onChange()
          }}
          onClose={close}
        />
      ) : null}
      {asking === 'codes' ? (
        <ProofSheet
          title={t('security.newCodes')}
          body={t('security.newCodesBody')}
          submitLabel={t('security.confirm')}
          onSubmit={async (proof) => {
            const res = await api<{ codes: string[] }>('/api/security/2fa/codes', { json: proof })
            setCodes(res.codes)
            await onChange()
          }}
          onClose={close}
        />
      ) : null}
      {setup ? (
        <SetupSheet
          setup={setup}
          onClose={() => setSetup(null)}
          onCodes={(list) => {
            setSetup(null)
            setCodes(list)
            void onChange()
          }}
        />
      ) : null}
      {codes ? <CodesSheet codes={codes} onClose={() => setCodes(null)} /> : null}
    </Card>
  )
}
