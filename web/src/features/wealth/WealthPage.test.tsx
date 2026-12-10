import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { Providers } from '../../app/Providers.tsx'
import { WealthPage } from './WealthPage.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const house = { id: 3, name: 'Casa', kind: 'property', debt: false, value: 15000000, updatedAt: '2026-11-01', history: [{ date: '2026-11-01', value: 15000000 }] }

function stub(assets: unknown[], calls: { url: string; method: string; body?: unknown }[]) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (url === '/api/wealth') {
      return Response.json({ accounts: [], goals: 0, assets, totals: { accounts: 0, goals: 0, assets: 15000000, total: 15000000 } })
    }
    if (url.startsWith('/api/summary')) return Response.json({ netWorth: { current: 0, series: [], parts: { accounts: 0, assets: 0 } } })
    return Response.json({}, { status: 201 })
  }))
}

describe('WealthPage', () => {
  it('adds a manual asset with its value and date', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = []
    stub([], calls)
    const user = userEvent.setup()
    render(<Providers><MemoryRouter><WealthPage /></MemoryRouter></Providers>)

    await user.click(await screen.findByRole('button', { name: 'Nuova voce' }))
    await user.type(screen.getByLabelText('Nome'), 'ETF mondo')
    await user.selectOptions(screen.getByLabelText('Tipo'), 'investment')
    await user.type(screen.getByLabelText('Valore attuale'), '5000')
    await user.click(screen.getByRole('button', { name: 'Salva' }))

    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST' && c.url === '/api/wealth/assets')?.body).toMatchObject({
        name: 'ETF mondo', kind: 'investment', value: 500000,
      }),
    )
  })

  it('only sends a new value when it changed', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = []
    stub([house], calls)
    const user = userEvent.setup()
    render(<Providers><MemoryRouter><WealthPage /></MemoryRouter></Providers>)

    await user.click(await screen.findByRole('button', { name: /Casa/ }))
    const name = screen.getByLabelText('Nome')
    await user.clear(name)
    await user.type(name, 'Casa al mare')
    await user.click(screen.getByRole('button', { name: 'Salva' }))

    await waitFor(() => {
      const patch = calls.find((c) => c.method === 'PATCH')
      expect(patch?.url).toBe('/api/wealth/assets/3')
      expect(patch?.body).toEqual({ name: 'Casa al mare', kind: 'property' })
    })
  })
})
