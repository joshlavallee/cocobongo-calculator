import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App } from './App.tsx'
import { updateOnReturn } from './lib/newVersion.ts'
import './index.css'
import './themes.css'
import './palettes.css'
import './looks/parts.css'
import './looks/liquid.css'
import './looks/clay.css'
import './looks/neu.css'
import './looks/skeuo.css'

// Phones can say the connection dropped and never say it came back, most of all to home screen apps. By default that would stop every
// request for good, so this always tries, and a request that fails is simply tried again later.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, networkMode: 'always', refetchOnReconnect: true } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)

// Opens without a connection, with what was loaded last. Left out while developing, where saved files would hide changes.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined)
if (import.meta.env.PROD) updateOnReturn(import.meta.env.BASE_URL)
