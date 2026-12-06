import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { Providers } from '../../app/Providers.tsx'
import type { Goal } from '../../lib/queries.ts'
import { monthlyNeed } from './GoalCard.tsx'
import { PersonalGoalsPage } from './PersonalGoals.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const goal = (patch: Partial<Goal>): Goal => ({
  id: 1, name: 'Laptop', target: 120000, dueDate: null, saved: 0, scope: 'personal', createdBy: 1, contributions: [], ...patch,
})

describe('monthlyNeed', () => {
  it('splits what is missing over the months left', () => {
    expect(monthlyNeed(goal({ dueDate: '2027-04-01', saved: 30000 }), '2026-12-01')).toBe(22500)
  })

  it('is null without a date, past the date or once reached', () => {
    expect(monthlyNeed(goal({}), '2026-12-01')).toBeNull()
    expect(monthlyNeed(goal({ dueDate: '2026-11-01' }), '2026-12-01')).toBeNull()
    expect(monthlyNeed(goal({ dueDate: '2027-04-01', saved: 120000 }), '2026-12-01')).toBeNull()
  })
})

describe('PersonalGoalsPage', () => {
  it('withdraws from a goal to one of my accounts', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined })
      if (url === '/api/auth/me') {
        return Response.json({ user: { id: 1, name: 'Ema', username: 'ema', role: 'admin', color: '#fff' }, household: { name: 'Casa', currency: 'EUR', locale: 'it' } })
      }
      if (url.startsWith('/api/goals?')) return Response.json([goal({ saved: 50000 })])
      if (url === '/api/accounts') return Response.json([{ id: 5, name: 'Conto', scope: 'personal', archived: false, kind: 'checking', balance: 0, owners: [1] }])
      return Response.json({}, { status: 201 })
    }))
    const user = userEvent.setup()
    render(<Providers><MemoryRouter><PersonalGoalsPage /></MemoryRouter></Providers>)

    await user.click(await screen.findByRole('button', { name: 'Preleva' }))
    const amount = await screen.findByLabelText('Importo')
    expect(amount).toHaveValue('500,00')
    await user.clear(amount)
    await user.type(amount, '120')
    await user.click(screen.getAllByRole('button', { name: 'Preleva' }).at(-1)!)

    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST' && c.url === '/api/goals/1/withdraw')?.body).toMatchObject({ accountId: 5, amount: 12000 }),
    )
  })
})
