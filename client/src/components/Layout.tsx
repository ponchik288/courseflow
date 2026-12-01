import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { api, type User } from '../api'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `block rounded-lg px-3 py-2 text-sm transition ${
    isActive ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
  }`

export function Layout({ user, children }: { user: User; children: ReactNode }) {
  const queryClient = useQueryClient()
  const logout = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      queryClient.clear()
      queryClient.setQueryData(['me'], null)
    },
  })

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col gap-6 bg-slate-900 p-4 text-white md:w-60">
        <div className="px-3 text-lg font-semibold">CourseFlow</div>
        <nav className="flex gap-1 md:flex-col" aria-label="Основна навігація">
          <NavLink to="/dashboard" className={linkClass}>
            Мої роботи
          </NavLink>
          <NavLink to="/projects/new" className={linkClass}>
            Нова робота
          </NavLink>
        </nav>
        <div className="mt-auto px-3 text-sm">
          <div className="font-medium">{user.name}</div>
          <div className="truncate text-slate-400">{user.email}</div>
          <button
            type="button"
            onClick={() => logout.mutate()}
            className="mt-2 text-slate-300 underline-offset-2 hover:underline"
          >
            Вийти
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <div className="mx-auto max-w-4xl">{children}</div>
      </main>
    </div>
  )
}
