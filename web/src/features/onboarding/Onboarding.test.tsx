import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Onboarding } from './Onboarding.tsx'
import { Providers } from '../../app/Providers.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function mockFetch() {
  const calls: { url: string; body: unknown }[] = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ url, body })
    if (url === '/api/setup') {
      return Response.json(
        { user: { id: 1, name: 'Ema', role: 'admin' }, recoveryCode: 'ABCD-EFGH-JKMN-PQRS' },
        { status: 201 },
      )
    }
    if (url === '/api/invites') {
      return Response.json({ url: `/invite/tok-${body.name}`, expiresAt: '2026-12-04' }, { status: 201 })
    }
    return Response.json({}, { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return calls
}

describe('Onboarding', () => {
  it('sets up the family, invites people, and asks to save the code', async () => {
    const calls = mockFetch()
    const user = userEvent.setup()
    const done = vi.fn()
    render(
      <Providers>
        <Onboarding onDone={done} />
      </Providers>,
    )

    await user.type(screen.getByLabelText('Nome della famiglia'), 'Casa Licata')
    await user.click(screen.getByRole('button', { name: 'Continua' }))

    await user.type(screen.getByLabelText('Come ti chiami'), 'Ema')
    await user.type(screen.getByLabelText('Nome utente'), 'ema')
    await user.type(screen.getByLabelText('Password'), 'password-ema-1')
    await user.type(screen.getByLabelText('Codice di installazione'), 'setup-token')
    await user.click(screen.getByRole('button', { name: 'Continua' }))

    await user.type(await screen.findByLabelText('Nome'), 'Luca')
    await user.click(screen.getByRole('button', { name: 'Aggiungi' }))
    await screen.findByText(/tok-Luca/)
    await user.type(screen.getByLabelText('Nome'), 'Mamma')
    await user.click(screen.getByRole('button', { name: 'Aggiungi' }))
    await screen.findByText(/tok-Mamma/)
    await user.click(screen.getByRole('button', { name: 'Continua' }))

    expect(await screen.findByText('ABCD-EFGH-JKMN-PQRS')).toBeInTheDocument()
    const finish = screen.getByRole('button', { name: 'Entra' })
    expect(finish).toBeDisabled()
    await user.click(screen.getByLabelText('L’ho salvato in un posto sicuro'))
    expect(finish).toBeEnabled()
    await user.click(finish)
    expect(done).toHaveBeenCalled()

    expect(calls[0]).toEqual({
      url: '/api/setup',
      body: {
        token: 'setup-token',
        household: { name: 'Casa Licata', currency: 'EUR', locale: 'it' },
        admin: { name: 'Ema', username: 'ema', password: 'password-ema-1' },
      },
    })
    expect(calls.filter((c) => c.url === '/api/invites').map((c) => c.body)).toEqual([
      { name: 'Luca', role: 'member' },
      { name: 'Mamma', role: 'member' },
    ])
  })
})
