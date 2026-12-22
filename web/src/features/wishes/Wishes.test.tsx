import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { Providers } from '../../app/Providers.tsx'
import type { Wish, WishOption } from '../../lib/queries.ts'
import { FamilyWishPage } from './FamilyWishes.tsx'
import { draftOf, readDraft } from './draft.ts'
import { fitWithin } from './image.ts'
import { arrange, nearest, sharedLink } from './list.ts'
import { PlanPage } from './PlanPage.tsx'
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
  pauseUntil: null, autoCheck: false, checkStopped: false,
  createdAt: '2026-12-01', total: 40000, partial: false, remaining: 40000, spent: 0, missing: 40000, goal: null, purchases: [], image: null,
  parts: [{ id: 1, name: '', chosenId: 1, purchaseId: null, options: [option()] }], ...patch,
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
    const reply = routes[`${method} ${url}`]
    if (reply) return reply()
    return Response.json(url.startsWith('/api/budgets') ? { month: '', items: [], otherSpent: 0 } : [])
  }))
  return calls
}

const ema = {
  user: { id: 1, name: 'Ema', username: 'ema', role: 'admin', locale: 'it', theme: 'dark', color: '#fff' },
  household: { name: 'Casa', currency: 'EUR', locale: 'it' },
} as const

const show = (path: string) =>
  render(
    <Providers>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/wishes" element={<WishesPage />} />
          <Route path="/home/wishes/:id" element={<FamilyWishPage me={ema} />} />
          <Route path="/wishes/plan" element={<PlanPage />} />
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
        Response.json(wish({ partial: true, parts: [{ id: 7, name: '', chosenId: 1, purchaseId: null, options: [option(), option({ id: 2, title: 'Forerunner 570' })] }] })),
    })
    const user = userEvent.setup()
    show('/wishes/1')
    expect(await screen.findByText('totale parziale')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Scegli questa' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ url: '/api/wishes/1/parts/7', body: { chosenId: 2 } }))
  })
})

describe('wish money', () => {
  const afford = {
    balance: 100000, pending: 5000, reserve: 60000, available: 35000, missing: 40000, outcome: 'reserve',
    margin: null, month: null, problem: 'short_history',
  }
  const accounts = [{ id: 5, name: 'Conto', scope: 'personal', archived: false, kind: 'checking', balance: 100000, owners: [1] }]

  it('shows the whole calculation and no date without enough history', async () => {
    serve({ 'GET /api/wishes/1': () => Response.json(wish()), 'GET /api/wishes/1/afford': () => Response.json(afford) })
    show('/wishes/1')
    expect(await screen.findByText('Ci stai, ma intacchi la riserva')).toBeInTheDocument()
    for (const amount of ['1.000,00 €', '-50,00 €', '-600,00 €', '350,00 €']) {
      expect(screen.getByText((_, el) => el?.tagName === 'DD' && el.textContent?.replace(/\s/g, ' ') === amount)).toBeInTheDocument()
    }
    expect(screen.getByText(/niente data stimata/)).toBeInTheDocument()
  })

  it('shows what the purchase does to the budget before recording it', async () => {
    const month = new Date().toISOString().slice(0, 7)
    const calls = serve({
      'GET /api/wishes/1': () => Response.json(wish({ goal: { id: 3, name: 'Orologio', target: 40000, saved: 10000 }, missing: 30000 })),
      'GET /api/accounts': () => Response.json(accounts),
      'GET /api/categories': () => Response.json([{ id: 9, name: 'Shopping', kind: 'expense', archived: 0 }]),
      [`GET /api/budgets?month=${month}`]: () =>
        Response.json({ month, otherSpent: 0, items: [{ categoryId: 9, name: 'Shopping', color: '#fff', icon: '', amount: 45000, spent: 10000 }] }),
    })
    const user = userEvent.setup()
    show('/wishes/1')
    await user.click(await screen.findByRole('button', { name: 'Comprato' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('100,00 € tornano dall’obiettivo')
    await user.selectOptions(await screen.findByLabelText('Categoria'), '9')
    expect(await screen.findByText(/lo sfori di 50,00/)).toBeInTheDocument()
    expect(calls.some((c) => c.url.endsWith('/purchase'))).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Registra acquisto' }))
    await waitFor(() =>
      expect(calls.find((c) => c.url === '/api/wishes/1/purchase')?.body).toMatchObject({ amount: 40000, accountId: 5, categoryId: 9, partIds: [1] }),
    )
  })

  it('offers to update a goal that no longer matches, without doing it alone', async () => {
    const calls = serve({
      'GET /api/wishes/1': () => Response.json(wish({ goal: { id: 3, name: 'Orologio', target: 50000, saved: 0 } })),
    })
    const user = userEvent.setup()
    show('/wishes/1')
    const update = await screen.findByRole('button', { name: 'Aggiorna l’obiettivo' })
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false)
    await user.click(update)
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ url: '/api/goals/3', body: { target: 40000 } }))
  })

  it('reorders the plan', async () => {
    const item = (id: number, name: string, missing: number | null) => ({ id, name, missing, image: null, partial: false, dueDate: null })
    const items = [item(1, 'Orologio', 10000), item(2, 'Cuffie', 20000), item(3, 'Boh', null)]
    const calls = serve({
      'GET /api/wishes/plan': () => Response.json({ monthly: 10000, items }),
      'PUT /api/wishes/plan': () => Response.json({ monthly: 10000, items: [items[1], items[0], items[2]] }),
    })
    const user = userEvent.setup()
    show('/wishes/plan')
    await user.click(await screen.findByRole('button', { name: 'Sposta prima: Cuffie' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ monthly: 10000, order: [2, 1, 3] }))
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Cuffie')
    expect(screen.getByText(/fuori dal calcolo: Boh/)).toBeInTheDocument()
  })
})

describe('gifts', () => {
  it('keeps the gift expense private and warns before spoiling the surprise', async () => {
    const calls = serve({
      'GET /api/wishes/family/4': () =>
        Response.json({ ...wish({ id: 4, ownerId: 2, name: 'Cuffie' }), reservedBy: { id: 1, name: 'Ema', color: '#fff' }, parts: [] }),
      'GET /api/members': () => Response.json([{ id: 2, name: 'Giulia', color: '#fff', role: 'member' }]),
      'GET /api/accounts': () =>
        Response.json([
          { id: 5, name: 'Mio', scope: 'personal', archived: false, kind: 'checking', balance: 0, owners: [1] },
          { id: 6, name: 'Cointestato', scope: 'personal', archived: false, kind: 'checking', balance: 0, owners: [1, 2] },
        ]),
    })
    const user = userEvent.setup()
    show('/home/wishes/4')
    await user.click(await screen.findByRole('button', { name: 'Registra la spesa del regalo' }))
    const shared = await screen.findByRole('checkbox', { name: 'Per la famiglia' })
    expect(shared).not.toBeChecked()
    expect(screen.getByText(/resta privata/)).toBeInTheDocument()
    await user.click(shared)
    expect(screen.getByText(/addio sorpresa/)).toBeInTheDocument()
    await user.click(shared)
    await user.selectOptions(screen.getByLabelText('Con quale conto'), '6')
    expect(screen.getByText(/anche di Giulia/)).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Con quale conto'), '5')
    await user.click(screen.getByRole('button', { name: 'Salva' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST' && c.url === '/api/transactions')?.body).toMatchObject({ accountId: 5, forFamily: false, amount: 40000 }),
    )
  })
})

describe('second thoughts', () => {
  it('reads what Android shares, wherever the link ends up', () => {
    const read = (q: string) => sharedLink(new URLSearchParams(q))
    expect(read('')).toBeNull()
    expect(read('title=Orologio&url=https://shop.test/1')).toEqual({ link: 'https://shop.test/1', title: 'Orologio' })
    expect(read('text=Guarda qui https://shop.test/2')).toEqual({ link: 'https://shop.test/2', title: 'Guarda qui' })
    expect(read('text=javascript:alert(1)')?.link).toBe('')
  })

  it('opens a shared link without contacting the shop', async () => {
    const calls = serve({})
    show('/wishes?title=Orologio&text=https%3A%2F%2Fshop.test%2F1')
    expect(await screen.findByLabelText('Link')).toHaveValue('https://shop.test/1')
    expect(calls.some((c) => c.url.includes('preview'))).toBe(false)
  })

  it('proposes a pause above the threshold', async () => {
    const calls = serve({
      'GET /api/wishes/settings': () => Response.json({ reserve: 0, monthly: 0, pauseOver: 30000 }),
      'POST /api/wishes': () => Response.json(wish({ id: 9 }), { status: 201 }),
      'PATCH /api/wishes/9': () => Response.json(wish({ id: 9 })),
    })
    const user = userEvent.setup()
    show('/wishes')
    await screen.findByText(/pausa sopra/)
    await user.click(screen.getByRole('button', { name: 'Nuovo desiderio' }))
    await user.type(screen.getByLabelText('Nome'), 'Orologio')
    await user.click(screen.getByRole('button', { name: 'Salva' }))
    await user.click(await screen.findByRole('button', { name: '14 giorni' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ status: 'paused', pauseUntil: expect.any(String) }))
  })

  it('asks if it is still wanted once the pause is over', async () => {
    const calls = serve({ 'GET /api/wishes/1': () => Response.json(wish({ status: 'paused', pauseUntil: '2026-01-01' })) })
    show('/wishes/1')
    await userEvent.click(await screen.findByRole('button', { name: 'No, lascio perdere' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ status: 'dropped' }))
  })

  it('picks the wish closest to done', () => {
    const goal = (saved: number) => ({ id: 1, name: 'x', target: 40000, saved })
    const list = [
      wish({ id: 1, missing: 100, status: 'paused' }),
      wish({ id: 2, missing: 40000 }),
      wish({ id: 3, missing: 10000, goal: goal(30000) }),
      wish({ id: 4, missing: null, total: null }),
    ]
    expect(nearest(list)?.id).toBe(3)
    expect(nearest([])).toBeUndefined()
  })
})
