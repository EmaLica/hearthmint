import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import '@fontsource-variable/inter'
import './styles/tokens.css'
import './styles/base.css'
import { Providers } from './app/Providers.tsx'
import { AppRoutes } from './app/router.tsx'

document.documentElement.dataset.theme = localStorage.getItem('hm.theme') ?? 'dark'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </Providers>
  </StrictMode>,
)
