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
      if (url === '/api/payments') return Response.json([])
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
})
