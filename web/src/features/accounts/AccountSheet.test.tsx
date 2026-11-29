import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Providers } from '../../app/Providers.tsx'
import { AccountSheet } from './AccountSheet.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const account = { id: 9, name: 'Postepay', kind: 'other' as const, scope: 'personal' as const, openingBalance: 0, balance: 1200, archived: false, owners: [1] }

describe('AccountSheet', () => {
  it('renames and deletes an account after confirming', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined })
        return Response.json({ ok: true })
      }),
    )
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(
      <Providers>
        <AccountSheet account={account} onClose={onClose} />
      </Providers>,
    )
    const name = screen.getByLabelText('Nome')
    await user.clear(name)
    await user.type(name, 'Carta')
    await user.click(screen.getByRole('button', { name: 'Salva' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true))
    expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ url: '/api/accounts/9', body: { name: 'Carta' } })

    await user.click(screen.getByRole('button', { name: 'Elimina conto' }))
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Sì, elimina' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.url === '/api/accounts/9')).toBe(true))
  })
})
