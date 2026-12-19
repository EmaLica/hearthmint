import { z } from 'zod'
import { isRealDate } from './dates.ts'

export const transactionKinds = ['expense', 'income', 'transfer'] as const
export const accountKinds = ['cash', 'checking', 'savings', 'investment', 'other'] as const

export type TransactionKind = (typeof transactionKinds)[number]
export type AccountKind = (typeof accountKinds)[number]

const cents = z.number().int().positive().max(1_000_000_000_00)
export const isoDate = z.string().refine(isRealDate, 'invalid date')

export const transactionInput = z
  .object({
    id: z.uuid(),
    kind: z.enum(transactionKinds),
    amount: cents,
    accountId: z.number().int().positive(),
    transferAccountId: z.number().int().positive().optional(),
    categoryId: z.number().int().positive().optional(),
    date: isoDate,
    note: z.string().trim().max(500).optional(),
    forFamily: z.boolean().optional(),
  })
  .refine((t) => t.kind !== 'transfer' || (t.transferAccountId && t.transferAccountId !== t.accountId), {
    message: 'transfer needs a different destination account',
    path: ['transferAccountId'],
  })

export const accountInput = z.object({
  name: z.string().trim().min(1).max(60),
  kind: z.enum(accountKinds),
  openingBalance: z.number().int().default(0),
  scope: z.enum(['personal', 'family']).default('personal'),
  ownerIds: z.array(z.number().int().positive()).max(20).optional(),
})

export const categoryInput = z.object({
  name: z.string().trim().min(1).max(40),
  kind: z.enum(['expense', 'income']),
  icon: z.string().max(32).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
})

export const assetKinds = ['property', 'investment', 'vehicle', 'valuables', 'other', 'mortgage', 'loan', 'debt'] as const
export type AssetKind = (typeof assetKinds)[number]

// mutui, prestiti e debiti si sottraggono dal patrimonio
export const isDebtKind = (kind: AssetKind) => kind === 'mortgage' || kind === 'loan' || kind === 'debt'

export const assetInput = z.object({
  name: z.string().trim().min(1).max(60),
  kind: z.enum(assetKinds),
  value: cents,
  date: isoDate.optional(),
})

export type TransactionInput = z.infer<typeof transactionInput>
export type AccountInput = z.input<typeof accountInput>
export type CategoryInput = z.infer<typeof categoryInput>
