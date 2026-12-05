import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { Providers } from '../../app/Providers.tsx'
import { BudgetPage } from './BudgetPage.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const categories = [
  { id: 1, name: 'Spesa', kind: 'expense', archived: 0 },
  { id: 2, name: 'Svago', kind: 'expense', archived: 0 },
]

describe('BudgetPage', () => {
  it('shows what is left and flags an overspent category', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.startsWith('/api/budgets')) {
        return Response.json({
          month: '2026-11',
          otherSpent: 0,
          items: [
            { categoryId: 1, name: 'Spesa', color: '#7fe0bd', icon: 'dot', amount: 30000, spent: 12000 },
            { categoryId: 2, name: 'Svago', color: '#eab06c', icon: 'dot', amount: 10000, spent: 14000 },
          ],
        })
      }
      if (url === '/api/categories') return Response.json(categories)
      return Response.json({})
    }))
    render(<Providers><MemoryRouter><BudgetPage /></MemoryRouter></Providers>)

    expect(await screen.findByText(/Restano 180,00/)).toBeInTheDocument()
    expect(screen.getByText(/Sforato di 40,00/)).toBeInTheDocument()
  })

  it('creates a budget for a category without one', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined })
      if (url.startsWith('/api/budgets') && !init?.method) return Response.json({ month: '2026-11', otherSpent: 0, items: [] })
      if (url === '/api/categories') return Response.json(categories)
      if (url.startsWith('/api/summary')) return Response.json({ byCategory: [] })
      return Response.json({ categoryId: 1, amount: 25000 })
    }))
    const user = userEvent.setup()
    render(<Providers><MemoryRouter><BudgetPage /></MemoryRouter></Providers>)

    await user.click((await screen.findAllByRole('button', { name: 'Nuovo budget' }))[0]!)
    await user.type(screen.getByLabelText('Budget mensile'), '250')
    await user.click(screen.getByRole('button', { name: 'Salva' }))

    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PUT')).toMatchObject({ url: '/api/budgets/1', body: { amount: 25000 } }),
    )
  })
})
