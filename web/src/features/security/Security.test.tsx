import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { Providers } from '../../app/Providers.tsx'
import { isCacheableApi } from '../../lib/api-cache.ts'
import { qr } from '../../lib/qr.ts'
import { Login } from '../auth/Login.tsx'
import { deviceName } from './device.ts'
import { SecurityPage } from './SecurityPage.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const info = { twoFactor: false, codesLeft: 0, sessions: [{ id: 1, current: true, lastSeenAt: '2026-12-01T10:00:00Z', userAgent: null }], events: [] }

function serve(reply: (url: string, body: Record<string, unknown>) => Response | undefined) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => reply(url, init?.body ? JSON.parse(String(init.body)) : {}) ?? Response.json(info)))
}
const show = (el: React.ReactNode) =>
  render(
    <Providers>
      <MemoryRouter>{el}</MemoryRouter>
    </Providers>,
  )

describe('qr', () => {
  it('draws the same code a reader has already confirmed', () => {
    const rows = qr('hearthmint').map((r) => r.map((on) => (on ? '#' : '.')).join(''))
    expect(rows).toHaveLength(21)
    expect(rows.slice(7, 13)).toEqual([
      '........#.#..........',
      '###.#####.#.###...#..',
      '.#.#....####.####..##',
      '##..###.####.########',
      '#.#.#.....###......#.',
      '###..##.#.##...#.....',
    ])
    expect(qr('x'.repeat(134))).toHaveLength(41)
    expect(() => qr('x'.repeat(135))).toThrow()
  })
})

describe('security', () => {
  it('asks for the code at login only when the server wants it', async () => {
    const done = vi.fn()
    serve((url, body) => {
      if (url !== '/api/auth/login') return undefined
      if (!body.code) return Response.json({ error: 'code_required' }, { status: 401 })
      return body.code === '123456' ? Response.json({ user: { id: 1 } }) : Response.json({ error: 'wrong_code' }, { status: 401 })
    })
    const user = userEvent.setup()
    show(<Login onDone={done} />)
    await user.type(screen.getByLabelText('Nome utente'), 'ema')
    await user.type(screen.getByLabelText('Password'), 'password-ema-1')
    expect(screen.queryByLabelText('Codice di verifica')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Entra' }))
    await user.type(await screen.findByLabelText('Codice di verifica'), '000000')
    await user.click(screen.getByRole('button', { name: 'Entra' }))
    expect(await screen.findByText(/Codice sbagliato/)).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Codice di verifica'))
    await user.type(screen.getByLabelText('Codice di verifica'), '123456')
    await user.click(screen.getByRole('button', { name: 'Entra' }))
    await waitFor(() => expect(done).toHaveBeenCalled())
  })

  it('sets up the second step and shows the backup codes', async () => {
    serve((url) => {
      if (url === '/api/security/2fa/start') return Response.json({ secret: 'ABCDEFGH', uri: 'otpauth://totp/Hearthmint:ema?secret=ABCDEFGH' })
      if (url === '/api/security/2fa/enable') return Response.json({ codes: ['AAAA-1111', 'BBBB-2222'] })
      return undefined
    })
    const user = userEvent.setup()
    show(<SecurityPage />)
    await user.click(await screen.findByRole('button', { name: 'Attiva' }))
    await user.type(screen.getByLabelText('La tua password'), 'password-ema-1')
    await user.click(screen.getAllByRole('button', { name: 'Attiva' }).at(-1)!)
    expect(await screen.findByRole('img', { name: /QR/ })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Codice di verifica'), '123456')
    await user.click(screen.getByRole('button', { name: 'Conferma' }))
    expect(await screen.findByText('BBBB-2222')).toBeInTheDocument()
  })

  it('names devices and keeps the log off the phone cache', () => {
    expect(deviceName('Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36')).toBe('Chrome · Android')
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0) Version/19.0 Safari/604.1')).toBe('Safari · iPhone')
    expect(deviceName(null)).toBeNull()
    expect(isCacheableApi('/api/security')).toBe(false)
  })
})
