import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Providers } from '../../app/Providers.tsx'
import { NewAccountSheet } from './NewAccountSheet.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const me = { user: { id: 1, name: 'Ema', username: 'ema', role: 'admin', locale: 'it', theme: 'dark', color: '#fff' }, household: { name: 'Casa', currency: 'EUR', locale: 'it' } } as const

async function fill(balance: string) {
  const calls: { url: string; method: string; body?: unknown }[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined })
    return Response.json(url === '/api/members' ? [] : { id: 9 }, { status: init?.method === 'POST' ? 201 : 200 })
  }))
  const user = userEvent.setup()
  render(<Providers><NewAccountSheet open onOpenChange={() => {}} me={me as never} /></Providers>)
  await user.type(screen.getByLabelText('Nome'), 'Carta')
  if (balance) await user.type(screen.getByLabelText('Saldo attuale'), balance)
  await user.click(screen.getByRole('button', { name: 'Salva' }))
  return calls
}

describe('NewAccountSheet', () => {
  it('lets a card start in the red', async () => {
    const calls = await fill('-120,50')
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ name: 'Carta', openingBalance: -12050 }))
  })

  it('accepts an explicit zero', async () => {
    const calls = await fill('0')
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ openingBalance: 0 }))
  })

  it('says so when the amount makes no sense', async () => {
    const calls = await fill('abc')
    expect(await screen.findByText('Importo non valido.')).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })
})
