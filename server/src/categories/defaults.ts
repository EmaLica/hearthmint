import type { DB } from '../db/index.ts'

type Def = { it: string; en: string; icon: string; color: string; kind: 'expense' | 'income' }

export const defaults: Def[] = [
  { it: 'Spesa', en: 'Groceries', icon: 'cart', color: '#7fb77e', kind: 'expense' },
  { it: 'Casa', en: 'Home', icon: 'home', color: '#c9a66b', kind: 'expense' },
  { it: 'Bollette', en: 'Bills', icon: 'bolt', color: '#e0b84f', kind: 'expense' },
  { it: 'Trasporti', en: 'Transport', icon: 'car', color: '#6fa3d8', kind: 'expense' },
  { it: 'Carburante', en: 'Fuel', icon: 'fuel', color: '#5b8fc7', kind: 'expense' },
  { it: 'Fuori casa', en: 'Eating out', icon: 'fork', color: '#e08a6a', kind: 'expense' },
  { it: 'Salute', en: 'Health', icon: 'heart', color: '#d77a8f', kind: 'expense' },
  { it: 'Svago', en: 'Leisure', icon: 'ticket', color: '#a68bd6', kind: 'expense' },
  { it: 'Shopping', en: 'Shopping', icon: 'bag', color: '#cf8fc0', kind: 'expense' },
  { it: 'Abbonamenti', en: 'Subscriptions', icon: 'repeat', color: '#8f9bb3', kind: 'expense' },
  { it: 'Istruzione', en: 'Education', icon: 'book', color: '#73b5b0', kind: 'expense' },
  { it: 'Regali', en: 'Gifts', icon: 'gift', color: '#d9a05b', kind: 'expense' },
  { it: 'Altro', en: 'Other', icon: 'dot', color: '#8a8f98', kind: 'expense' },
  { it: 'Stipendio', en: 'Salary', icon: 'briefcase', color: '#6cc59a', kind: 'income' },
  { it: 'Paghetta', en: 'Allowance', icon: 'coins', color: '#9ccf7a', kind: 'income' },
  { it: 'Rimborsi', en: 'Refunds', icon: 'undo', color: '#7cc1c9', kind: 'income' },
  { it: 'Altre entrate', en: 'Other income', icon: 'plus', color: '#8fbf9f', kind: 'income' },
]

export function seedDefaultCategories(db: DB, userId: number, locale: 'it' | 'en') {
  const insert = db.prepare(
    'INSERT INTO categories (user_id, name, kind, icon, color, sort) VALUES (?, ?, ?, ?, ?, ?)',
  )
  defaults.forEach((d, i) => insert.run(userId, d[locale], d.kind, d.icon, d.color, i))
}
