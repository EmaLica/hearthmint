import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AccountInput, AssetKind, WishPriority, WishStatus, WishVisibility } from '@hearthmint/shared'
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

export type PersonalPayment = {
  id: number
  name: string
  amount: number
  recurrence: 'none' | 'monthly' | 'quarterly' | 'semiannual' | 'annual'
  bookingMode: 'immediate' | 'on_payment'
  accountId: number | null
  categoryId: number | null
  dueDate: string
  occurrenceId: number
  occurrenceAmount: number
  status: 'pending' | 'paid' | 'cancelled'
  transactionId: string | null
  active: number
}

export type Summary = {
  month: string
  income: number
  expense: number
  net: number
  byCategory: { categoryId: number; name: string; color: string; amount: number }[]
  cashflow: { month: string; income: number; expense: number }[]
  netWorth: { current: number; series: { month: string; value: number }[]; parts: { accounts: number; assets: number } }
  recent: Transaction[]
}

export type BudgetItem = { categoryId: number; name: string; color: string; icon: string; amount: number; spent: number }
export type Budgets = { month: string; items: BudgetItem[]; otherSpent: number }

export type Asset = {
  id: number
  name: string
  kind: AssetKind
  debt: boolean
  value: number
  updatedAt: string
  history: { date: string; value: number }[]
}

export type Wealth = {
  accounts: { id: number; name: string; kind: Account['kind']; balance: number }[]
  goals: number
  assets: Asset[]
  totals: { accounts: number; goals: number; assets: number; total: number }
}

export type ShareMode = 'none' | 'total' | 'detail'

export type SharedWealth = {
  user: { id: number; name: string; color: string }
  mode: Exclude<ShareMode, 'none'>
  total: number
  accounts?: { name: string; kind: Account['kind']; balance: number }[]
  goals?: number
  assets?: { name: string; kind: AssetKind; debt: boolean; value: number }[]
}

export type Member = { id: number; name: string; color: string; role: string }

export const useAccounts = () => useQuery({ queryKey: ['accounts'], queryFn: () => api<Account[]>('/api/accounts') })
export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/api/categories'), staleTime: 300_000 })
export const useMembers = () =>
  useQuery({ queryKey: ['members'], queryFn: () => api<Member[]>('/api/members'), staleTime: 300_000 })
export const useSummary = (month: string) =>
  useQuery({ queryKey: ['summary', month], queryFn: () => api<Summary>(`/api/summary?month=${month}`) })
// il server restituisce al massimo questi movimenti per richiesta
export const TRANSACTION_LIMIT = 500

export const useTransactions = (month: string, q = '') =>
  useQuery({
    queryKey: ['transactions', month, q],
    queryFn: () => api<Transaction[]>(`/api/transactions?month=${month}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
  })

export const useBudgets = (month: string) =>
  useQuery({ queryKey: ['budgets', month], queryFn: () => api<Budgets>(`/api/budgets?month=${month}`) })

export const useWealth = () => useQuery({ queryKey: ['wealth'], queryFn: () => api<Wealth>('/api/wealth') })

export const useSharing = () => useQuery({ queryKey: ['wealth', 'sharing'], queryFn: () => api<{ mode: ShareMode }>('/api/wealth/sharing') })
export const useSharedWealth = () => useQuery({ queryKey: ['wealth', 'family'], queryFn: () => api<SharedWealth[]>('/api/wealth/family') })

export const usePayments = () => useQuery({ queryKey: ['payments'], queryFn: () => api<PersonalPayment[]>('/api/payments') })

export type PaidItem = { id: string; name: string; amount: number; date: string }
export const usePaidHistory = () =>
  useQuery({ queryKey: ['payments', 'history'], queryFn: () => api<PaidItem[]>('/api/payments/history') })

export function useInvalidateMoney() {
  const qc = useQueryClient()
  return () =>
    Promise.all(['accounts', 'summary', 'transactions', 'budgets', 'wealth', 'wishes', 'payments'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

export function useRefreshPayments() {
  return useInvalidateMoney()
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

export type FeedItem = {
  id: string
  kind: 'expense' | 'income'
  amount: number
  date: string
  note: string | null
  categoryName: string | null
  categoryIcon: string | null
  categoryColor: string | null
  accountName: string | null
  user: { id: number; name: string; color: string }
}

export type FamilySummary = {
  month: string
  balance: number
  spent: number
  byMember: { userId: number; name: string; color: string; amount: number }[]
  byCategory: { name: string; color: string; amount: number }[]
  feed: FeedItem[]
}

export type Deadline = {
  id: number
  name: string
  amount: number
  dueDate: string
  recurrence: 'none' | 'monthly' | 'quarterly' | 'semiannual' | 'annual'
  kind: 'car' | 'home' | 'tax' | 'insurance' | 'health' | 'other'
  responsibleId: number | null
  remindDays: number
  done: boolean
}

export type Goal = {
  id: number
  name: string
  target: number
  dueDate: string | null
  saved: number
  scope: 'family' | 'personal'
  createdBy: number
  contributions: { amount: number; date: string; user: { id: number; name: string; color: string } }[]
}

export type MoneyRequest = {
  id: number
  fromUser: { id: number; name: string; color: string }
  toUser: { id: number; name: string; color: string }
  amount: number
  reason: string
  status: 'pending' | 'approved' | 'declined' | 'cancelled'
  createdAt: string
}

export const useFamilySummary = (month: string) =>
  useQuery({ queryKey: ['family', 'summary', month], queryFn: () => api<FamilySummary>(`/api/family/summary?month=${month}`) })
export const useDeadlines = () => useQuery({ queryKey: ['family', 'deadlines'], queryFn: () => api<Deadline[]>('/api/deadlines') })
export const useGoals = (scope: Goal['scope'] = 'family') =>
  useQuery({ queryKey: ['family', 'goals', scope], queryFn: () => api<Goal[]>(`/api/goals?scope=${scope}`) })
export const useRequests = () =>
  useQuery({
    queryKey: ['family', 'requests'],
    queryFn: () => api<{ received: MoneyRequest[]; sent: MoneyRequest[] }>('/api/requests'),
  })

export function useRefreshFamily() {
  const qc = useQueryClient()
  const money = useInvalidateMoney()
  return () => Promise.all([qc.invalidateQueries({ queryKey: ['family'] }), money()])
}

export type WishOption = {
  id: number
  title: string
  url: string | null
  shop: string | null
  price: number | null
  // solo nei propri desideri
  targetPrice?: number | null
  shipping: number
  duties: number
  otherCosts: number
  originalAmount: number | null
  originalCurrency: string | null
  pros: string | null
  cons: string | null
  total: number | null
  image: string | null
  history: { points: { price: number; date: string }[]; min: number; max: number; change: number } | null
}

export type WishPart = { id: number; name: string; chosenId: number | null; purchaseId: string | null; options: WishOption[] }

export type Wish = {
  id: number
  ownerId: number
  name: string
  note: string | null
  priority: WishPriority
  dueDate: string | null
  visibility: WishVisibility
  status: WishStatus
  pauseUntil: string | null
  autoCheck: boolean
  checkStopped: boolean
  createdAt: string
  total: number | null
  partial: boolean
  remaining: number | null
  spent: number
  missing: number | null
  goal: { id: number; name: string; target: number; saved: number } | null
  purchases: { id: string; amount: number; date: string }[]
  image: string | null
  parts: WishPart[]
}

export type Affordability = {
  balance: number
  pending: number
  reserve: number
  available: number
  missing: number | null
  outcome: 'yes' | 'reserve' | 'no' | null
  margin: { income: number; expense: number; house: number; average: number } | null
  month: string | null
  problem: 'short_history' | 'no_margin' | 'too_far' | null
}

export type WishPlan = { monthly: number; items: Pick<Wish, 'id' | 'name' | 'image' | 'missing' | 'partial' | 'dueDate'>[] }

export type LinkPreview = {
  title: string | null
  image: string | null
  price: number | null
  currency: string | null
  shop: string | null
}

export const useWishes = () => useQuery({ queryKey: ['wishes'], queryFn: () => api<Wish[]>('/api/wishes') })
export const useWishSettings = () =>
  useQuery({ queryKey: ['wishes', 'settings'], queryFn: () => api<{ reserve: number; pauseOver: number | null }>('/api/wishes/settings') })
export const useWish = (id: number) =>
  useQuery({ queryKey: ['wishes', id], queryFn: () => api<Wish>(`/api/wishes/${id}`) })

export const useAffordability = (id: number) =>
  useQuery({ queryKey: ['wishes', id, 'afford'], queryFn: () => api<Affordability>(`/api/wishes/${id}/afford`) })
export const useWishPlan = () => useQuery({ queryKey: ['wishes', 'plan'], queryFn: () => api<WishPlan>('/api/wishes/plan') })

// un acquisto tocca conti, obiettivi e budget
export const useRefreshWishes = useRefreshFamily

export type SharedWish = Pick<Wish, 'id' | 'ownerId' | 'name' | 'note' | 'priority' | 'dueDate' | 'status' | 'total' | 'partial' | 'image'> & {
  parts: (Omit<WishPart, 'purchaseId'> & { bought: boolean })[]
  // manca del tutto nei propri desideri
  reservedBy?: { id: number; name: string; color: string } | null
}

export type WishGroup = { user: { id: number; name: string; color: string }; wishes: SharedWish[] }

export type WishReservation = {
  id: number
  wishId: number | null
  wishName: string
  closedReason: 'bought' | 'dropped' | 'private' | 'deleted' | null
  owner: { id: number; name: string; color: string }
}

export const useFamilyWishes = () =>
  useQuery({ queryKey: ['wishes', 'family'], queryFn: () => api<WishGroup[]>('/api/wishes/family') })
export const useFamilyWish = (id: number) =>
  useQuery({ queryKey: ['wishes', 'family', id], queryFn: () => api<SharedWish>(`/api/wishes/family/${id}`) })
export const useWishReservations = () =>
  useQuery({ queryKey: ['wishes', 'reservations'], queryFn: () => api<WishReservation[]>('/api/wishes/reservations') })
