import { createContext, useContext } from 'react'
import { it } from './it.ts'
import { en } from './en.ts'

export type Locale = 'it' | 'en'
export type Key = keyof typeof it

const dicts = { it, en }

export function translate(locale: Locale, key: Key, vars?: Record<string, string | number>): string {
  const text: string = dicts[locale][key] ?? it[key]
  return vars ? text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? '')) : text
}

export const LocaleContext = createContext<{ locale: Locale; setLocale: (l: Locale) => void }>({
  locale: 'it',
  setLocale: () => {},
})

export function useT() {
  const { locale } = useContext(LocaleContext)
  return Object.assign((key: Key, vars?: Record<string, string | number>) => translate(locale, key, vars), {
    locale,
  })
}
