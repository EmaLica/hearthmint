import { useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { LocaleContext, type Locale } from '../lib/i18n/index.ts'

function initialLocale(): Locale {
  const saved = localStorage.getItem('hm.locale')
  if (saved === 'it' || saved === 'en') return saved
  return navigator.language.startsWith('it') ? 'it' : 'en'
}

export function Providers({ children, locale: forced }: { children: ReactNode; locale?: Locale }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15_000 } } }),
  )
  const [locale, setLocaleState] = useState<Locale>(forced ?? (import.meta.env.MODE === 'test' ? 'it' : initialLocale()))
  const setLocale = (l: Locale) => {
    localStorage.setItem('hm.locale', l)
    document.documentElement.lang = l
    setLocaleState(l)
  }
  return (
    <QueryClientProvider client={client}>
      <LocaleContext.Provider value={{ locale, setLocale }}>{children}</LocaleContext.Provider>
    </QueryClientProvider>
  )
}
