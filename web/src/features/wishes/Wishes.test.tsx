import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { Providers } from '../../app/Providers.tsx'
import type { Wish, WishOption } from '../../lib/queries.ts'
import { draftOf, readDraft } from './draft.ts'
import { fitWithin } from './image.ts'
import { arrange } from './list.ts'
import { WishesPage } from './WishesPage.tsx'
import { WishPage } from './WishPage.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const option = (patch: Partial<WishOption> = {}): WishOption => ({
  id: 1, title: 'Forerunner 265', url: 'https://shop.test/265', shop: 'Shop', price: 40000, shipping: 0, duties: 0, otherCosts: 0,
  originalAmount: null, originalCurrency: null, pros: null, cons: null, total: 40000, image: null, history: null, ...patch,
})

const wish = (patch: Partial<Wish> = {}): Wish => ({
  id: 1, ownerId: 1, name: 'Orologio', note: null, priority: 'medium', dueDate: null, visibility: 'private', status: 'active',
  createdAt: '2026-12-01', total: 40000, partial: false, image: null, parts: [{ id: 1, name: '', chosenId: 1, options: [option()] }], ...patch,
})

type Call = { url: string; method: string; body?: unknown }

function serve(routes: Record<string, () => Response>) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push({ url, method, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined })
    if (url === '/api/auth/me') {
      return Response.json({ user: { id: 1, name: 'Ema', username: 'ema', role: 'admin', color: '#fff' }, household: { name: 'Casa', currency: 'EUR', locale: 'it' } })
    }
    return routes[`${method} ${url}`]?.() ?? Response.json([])
  }))
  return calls
}

const show = (path: string) =>
  render(
    <Providers>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/wishes" element={<WishesPage />} />
          <Route path="/wishes/:id" element={<WishPage />} />
        </Routes>
      </MemoryRouter>
    </Providers>,
  )

describe('option draft', () => {
  it('reads amounts, keeps zero extras and refuses odd links', () => {
    const read = readDraft({ ...draftOf(), title: 'X', price: '1.299,50', shipping: '0', duties: '12' }, 'it')
    expect(read.input).toMatchObject({ price: 129950, shipping: 0, duties: 1200, otherCosts: 0, url: null })
    expect(readDraft({ ...draftOf(), url: 'javascript:alert(1)' }, 'it').error).toBe('wish.badLink')
    expect(readDraft({ ...draftOf(), price: 'boh' }, 'it').error).toBe('errors.amount')
    expect(readDraft({ ...draftOf(), shipping: '-5' }, 'it').error).toBe('errors.amount')
  })

  it('shrinks pictures without changing their shape', () => {
    expect(fitWithin(2000, 1000)).toEqual({ width: 800, height: 400 })
    expect(fitWithin(300, 200)).toEqual({ width: 300, height: 200 })
  })
})

describe('wish list', () => {
  it('filters and sorts, leaving wishes without a price at the end', () => {
    const list = [
      wish({ id: 1, priority: 'low', total: null }),
      wish({ id: 2, priority: 'high', total: 900 }),
      wish({ id: 3, priority: 'medium', total: 100, dueDate: '2027-01-01' }),
      wish({ id: 4, status: 'dropped' }),
    ]
    const ids = (sort: 'priority' | 'price' | 'date') => arrange(list, { status: 'active', priority: 'all', sort }).map((w) => w.id)
    expect(ids('priority')).toEqual([2, 3, 1])
    expect(ids('price')).toEqual([3, 2, 1])
    expect(ids('date')).toEqual([3, 2, 1])
    expect(arrange(list, { status: 'all', priority: 'low', sort: 'date' }).map((w) => w.id)).toEqual([1])
  })

  it('reads a pasted link and saves only after I confirm', async () => {
    const calls = serve({
      'POST /api/wishes/preview': () => Response.json({ title: 'Forerunner 265', image: null, price: 44999, currency: 'EUR', shop: 'Shop' }),
      'POST /api/wishes': () => Response.json(wish(), { status: 201 }),
    })
    const user = userEvent.setup()
    show('/wishes')
    await user.click(await screen.findByRole('button', { name: 'Nuovo desiderio' }))
    await user.click(await screen.findByLabelText('Link'))
    await user.paste('https://shop.test/265')
    await waitFor(() => expect(screen.getByLabelText('Nome')).toHaveValue('Forerunner 265'))
    expect(screen.getByLabelText(/^Prezzo \(/)).toHaveValue('449,99')
    expect(calls.some((c) => c.method === 'POST' && c.url === '/api/wishes')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Salva' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST' && c.url === '/api/wishes')?.body).toMatchObject({
        name: 'Forerunner 265', option: { price: 44999, url: 'https://shop.test/265' },
      }),
    )
  })

  it('keeps the form usable when the shop blocks the request', async () => {
    const calls = serve({
      'POST /api/wishes/preview': () => Response.json({ error: 'refused' }, { status: 422 }),
      'POST /api/wishes': () => Response.json(wish(), { status: 201 }),
    })
    const user = userEvent.setup()
    show('/wishes')
    await user.click(await screen.findByRole('button', { name: 'Nuovo desiderio' }))
    await user.click(await screen.findByLabelText('Link'))
    await user.paste('https://shop.test/265')
    expect(await screen.findByText(/non fa leggere la pagina/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Nome'), 'Orologio')
    await user.click(screen.getByRole('button', { name: 'Salva' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.url === '/api/wishes')).toBe(true))
  })

  it('asks me to convert a price in another currency', async () => {
    serve({ 'POST /api/wishes/preview': () => Response.json({ title: 'Watch', image: null, price: 39900, currency: 'USD', shop: null }) })
    const user = userEvent.setup()
    show('/wishes')
    await user.click(await screen.findByRole('button', { name: 'Nuovo desiderio' }))
    await user.click(await screen.findByLabelText('Link'))
    await user.paste('https://shop.test/watch')
    expect(await screen.findByText(/Scrivi tu quanto fa in EUR/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Prezzo \(/)).toHaveValue('')
    expect(screen.getByLabelText('Valuta')).toHaveValue('USD')
  })
})

describe('wish detail', () => {
  it('hides parts until they are needed and opens shops safely', async () => {
    serve({ 'GET /api/wishes/1': () => Response.json(wish()) })
    show('/wishes/1')
    const link = await screen.findByRole('link', { name: /Shop/ })
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.queryByRole('button', { name: /Rinomina parte/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Dividi in parti' })).toBeInTheDocument()
  })

  it('switches the chosen option', async () => {
    const calls = serve({
      'GET /api/wishes/1': () =>
        Response.json(wish({ partial: true, parts: [{ id: 7, name: '', chosenId: 1, options: [option(), option({ id: 2, title: 'Forerunner 570' })] }] })),
    })
    const user = userEvent.setup()
    show('/wishes/1')
    expect(await screen.findByText('totale parziale')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Scegli questa' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ url: '/api/wishes/1/parts/7', body: { chosenId: 2 } }))
  })
})
