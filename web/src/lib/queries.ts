import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AccountInput } from '@hearthmint/shared'
import { api } from './api.ts'

export type Account = {
  id: number
  name: string
  kind: 'cash' | 'checking' | 'savings' | 'investment' | 'other'
  scope: 'personal' | 'family'
  openingBalance: number
  balance: number
  archived: boolean
  owners: number[]
}

export type Category = {
  id: number
  name: string
  kind: 'expense' | 'income'
  icon: string
  color: string
  sort: number
  archived: number
}

export type Transaction = {
  id: string
  kind: 'expense' | 'income' | 'transfer'
  amount: number
  accountId: number
  transferAccountId: number | null
  categoryId: number | null
  date: string
  note: string | null
  forFamily: boolean
  createdBy: number
  createdAt: string
}

export type Summary = {
  month: string
  income: number
  expense: number
  net: number
  byCategory: { categoryId: number; name: string; color: string; amount: number }[]
  cashflow: { month: string; income: number; expense: number }[]
  netWorth: { current: number; series: { month: string; value: number }[] }
  recent: Transaction[]
}

export type Member = { id: number; name: string; color: string; role: string }

export const useAccounts = () => useQuery({ queryKey: ['accounts'], queryFn: () => api<Account[]>('/api/accounts') })
export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/api/categories'), staleTime: 300_000 })
export const useMembers = () =>
  useQuery({ queryKey: ['members'], queryFn: () => api<Member[]>('/api/members'), staleTime: 300_000 })
export const useSummary = (month: string) =>
  useQuery({ queryKey: ['summary', month], queryFn: () => api<Summary>(`/api/summary?month=${month}`) })
export const useTransactions = (month: string, q = '') =>
  useQuery({
    queryKey: ['transactions', month, q],
    queryFn: () => api<Transaction[]>(`/api/transactions?month=${month}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
  })

export function useInvalidateMoney() {
  const qc = useQueryClient()
  return () =>
    Promise.all(['accounts', 'summary', 'transactions'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

export function useCreateAccount() {
  const refresh = useInvalidateMoney()
  return useMutation({
    mutationFn: (input: AccountInput) => api<Account>('/api/accounts', { json: input }),
    onSuccess: refresh,
  })
}

export function useDeleteTransaction() {
  const refresh = useInvalidateMoney()
  return useMutation({
    mutationFn: (id: string) => api(`/api/transactions/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  })
}
