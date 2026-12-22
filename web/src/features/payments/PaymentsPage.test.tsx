import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { Providers } from '../../app/Providers.tsx'
import { PaymentsPage } from './PaymentsPage.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('PaymentsPage', () => {
  it('creates a payment with immediate booking when selected', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined })
      if (url === '/api/accounts') return Response.json([{ id: 5, name: 'Revolut', scope: 'personal', archived: false }])
      if (url === '/api/categories') return Response.json([{ id: 7, name: 'Abbonamenti', kind: 'expense' }])
      if (url === '/api/wealth') return Response.json({ accounts: [], goals: 0, assets: [], totals: {} })
      if ((init?.method ?? 'GET') === 'GET') return Response.json([])
      return Response.json({ ok: true }, { status: 201 })
    }))
    const user = userEvent.setup()
    render(<Providers><MemoryRouter><PaymentsPage /></MemoryRouter></Providers>)

    await user.click(await screen.findByRole('button', { name: 'Nuovo pagamento' }))
    await user.type(screen.getByLabelText('Nome'), 'Musica')
    await user.type(screen.getByLabelText('Importo'), '12,99')
    await user.selectOptions(screen.getByLabelText('Quando conteggiarlo'), 'immediate')
    await user.click(screen.getByRole('button', { name: 'Salva' }))

    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/api/payments')?.body)
      .toMatchObject({ name: 'Musica', amount: 1299, recurrence: 'none', bookingMode: 'immediate', accountId: 5 }))
  })

  it('shows and pays the debts of the net worth page, and warns about doubles', async () => {
    const calls: { url: string; body?: unknown }[] = []
    const debt = { id: 1, name: 'Sushi a fabio', kind: 'debt', debt: true, value: 3800, updatedAt: '2026-12-21', history: [] }
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.body) calls.push({ url, body: JSON.parse(String(init.body)) })
      if (url === '/api/accounts') return Response.json([{ id: 5, name: 'Revolut', scope: 'personal', archived: false }])
      if (url === '/api/wealth') return Response.json({ accounts: [], goals: 0, assets: [debt], totals: {} })
      if (url === '/api/payments/history') return Response.json([{ id: 'x', name: 'Bollo', amount: 1000, date: '2026-12-20' }])
      return Response.json([])
    }))
    const user = userEvent.setup()
    render(<Providers><MemoryRouter><PaymentsPage /></MemoryRouter></Providers>)

    expect(await screen.findByText('Sushi a fabio')).toBeTruthy()
    expect(await screen.findByText('Bollo')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Nuovo pagamento' }))
    await user.type(screen.getByLabelText('Nome'), 'Sushi fabio')
    expect(screen.getByRole('status').textContent).toContain('Sushi a fabio')
    await user.click(screen.getByRole('button', { name: 'Chiudi' }))

    await user.click(screen.getByRole('button', { name: 'Paga Sushi a fabio' }))
    await user.click(screen.getByRole('button', { name: 'Segna pagato' }))
    await waitFor(() => expect(calls).toMatchObject([{ url: '/api/wealth/assets/1/pay', body: { amount: 3800, accountId: 5 } }]))
  })
})
