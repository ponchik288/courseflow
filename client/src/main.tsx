import '@fontsource-variable/manrope'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ApiError, UNAUTHORIZED_EVENT } from './api'
import App from './App.tsx'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      // Короткий збій (перезапуск сервера, обрив мережі) застосунок переживає сам: до трьох
      // повторів із паузами 1, 2 і 4 секунди. Відповіді 4xx не повторюються: «не знайдено»
      // чи «немає доступу» від повтору не зміняться.
      retry: (failureCount, error) =>
        failureCount < 3 && (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
    },
  },
})

// Сесія завершилася посеред роботи: скидаємо користувача, і захищені сторінки повертають на вхід.
window.addEventListener(UNAUTHORIZED_EVENT, () => queryClient.setQueryData(['me'], null))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
