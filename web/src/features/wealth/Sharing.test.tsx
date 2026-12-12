import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { Providers } from '../../app/Providers.tsx'
import { SharedWealth } from '../family/SharedWealth.tsx'
import { SharingCard } from './SharingCard.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('sharing', () => {
  it('saves the chosen mode', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined })
      if (init?.method === 'PUT') return Response.json({ mode: 'detail' })
      return Response.json({ mode: 'none' })
    }))
    const user = userEvent.setup()
    render(<Providers><SharingCard /></Providers>)

    await user.click(await screen.findByRole('radio', { name: 'Dettaglio' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ mode: 'detail' }))
    expect(await screen.findByText(/conti e le voci/)).toBeInTheDocument()
  })

  it('stays hidden when nobody shares', async () => {
    const fetchMock = vi.fn(async () => Response.json([]))
    vi.stubGlobal('fetch', fetchMock)
    const { container } = render(<Providers><MemoryRouter><SharedWealth /></MemoryRouter></Providers>)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('lists who shares their net worth', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/auth/me') return Response.json({ user: { id: 1 }, household: { name: 'Casa', currency: 'EUR', locale: 'it' } })
      return Response.json([{ user: { id: 2, name: 'Luca', color: '#7c9cff' }, mode: 'total', total: 2500000 }])
    }))
    render(<Providers><MemoryRouter><SharedWealth /></MemoryRouter></Providers>)
    expect(await screen.findByText('Luca')).toBeInTheDocument()
    expect(screen.getByText('solo totale')).toBeInTheDocument()
  })
})
