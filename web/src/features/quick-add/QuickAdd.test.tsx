import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Providers } from '../../app/Providers.tsx'
import { QuickAdd } from './QuickAdd.tsx'
import { clearOutbox } from './outbox.ts'

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  await clearOutbox()
})

function mockApi() {
  const posts: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        posts.push(body)
        return Response.json(body, { status: 201 })
      }
      if (url.startsWith('/api/accounts')) {
        return Response.json([{ id: 7, name: 'Conto', kind: 'checking', scope: 'personal', balance: 0, archived: false, owners: [1] }])
      }
      if (url.startsWith('/api/categories')) {
        return Response.json([
          { id: 1, name: 'Spesa', kind: 'expense', icon: 'cart', color: '#7fb77e', sort: 0, archived: 0 },
          { id: 2, name: 'Stipendio', kind: 'income', icon: 'briefcase', color: '#6cc59a', sort: 1, archived: 0 },
        ])
      }
      if (url.startsWith('/api/transactions')) return Response.json([])
      if (url.startsWith('/api/auth/me')) {
        return Response.json({ user: { id: 1 }, household: { name: 'Casa', currency: 'EUR', locale: 'it' } })
      }
      return Response.json({}, { status: 404 })
    }),
  )
  return posts
}

describe('QuickAdd', () => {
  it('turns keypad input into cents', async () => {
    const posts = mockApi()
    const user = userEvent.setup()
    render(
      <Providers>
        <QuickAdd open onOpenChange={() => {}} />
      </Providers>,
    )
    const save = await screen.findByRole('button', { name: 'Salva' })
    expect(save).toBeDisabled()

    for (const key of ['1', '2', ',', '5']) await user.click(screen.getByRole('button', { name: key }))
    expect(screen.getByTestId('amount')).toHaveTextContent('12,5')

    await user.click(await screen.findByRole('radio', { name: 'Spesa' }))
    await user.click(save)
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toMatchObject({ kind: 'expense', amount: 1250, accountId: 7, categoryId: 1 })
  })
  it('marks an expense for the family', async () => {
    const posts = mockApi()
    const user = userEvent.setup()
    render(
      <Providers>
        <QuickAdd open onOpenChange={() => {}} />
      </Providers>,
    )
    await screen.findByRole('button', { name: 'Salva' })
    for (const key of ['8', '0']) await user.click(screen.getByRole('button', { name: key }))
    await user.click(screen.getByRole('switch', { name: 'Per la famiglia' }))
    await user.click(screen.getByRole('button', { name: 'Salva' }))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toMatchObject({ amount: 8000, forFamily: true })
  })
})
