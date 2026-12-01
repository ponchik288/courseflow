import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { api, type User } from '../api'
import { useMe } from '../auth'
import { Logo } from '../components/Logo'
import { ThemeToggle } from '../components/ThemeToggle'
import { Button, ErrorText, Field } from '../components/ui'
import { STAGES } from '../stages'

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const isRegister = mode === 'register'
  const me = useMe()
  const queryClient = useQueryClient()
  const submit = useMutation({
    mutationFn: (body: Record<string, FormDataEntryValue>) =>
      api<{ user: User }>(`/auth/${mode}`, { method: 'POST', body }),
    onSuccess: ({ user }) => queryClient.setQueryData(['me'], user),
  })

  if (me.data) return <Navigate to="/dashboard" replace />

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit.mutate(Object.fromEntries(new FormData(event.currentTarget)))
  }

  return (
    <div className="relative grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="hidden flex-col justify-between border-r bg-surface p-10 lg:flex">
        <Link to="/" aria-label="CourseFlow: на головну" className="self-start">
          <Logo />
        </Link>
        <div>
          <p className="max-w-md text-4xl font-extrabold leading-tight">
            Від теми до <span className="marker">захисту</span> — крок за кроком
          </p>
          <ol className="mt-8 flex max-w-md flex-wrap gap-2">
            {STAGES.map((stage, index) => (
              <li
                key={stage.path}
                className="flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-medium text-muted"
              >
                <span className="text-xs font-bold tabular-nums text-accent">{index + 1}</span>
                {stage.title}
              </li>
            ))}
          </ol>
        </div>
        <p className="text-sm text-muted">Структура за вимогами факультету, література, текст, перевірка й експорт.</p>
      </aside>

      <main className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <Link to="/" aria-label="CourseFlow: на головну" className="mb-8 inline-block lg:hidden">
            <Logo />
          </Link>
          <h1 className="text-2xl font-extrabold">{isRegister ? 'Створіть обліковий запис' : 'З поверненням'}</h1>
          <p className="mt-1 text-sm text-muted">
            {isRegister ? 'Потрібні лише імʼя, пошта й пароль.' : 'Увійдіть, щоб продовжити роботу.'}
          </p>

          {/* key скидає поля під час перемикання між входом і реєстрацією */}
          <form key={mode} onSubmit={onSubmit} className="mt-6 space-y-4">
            {isRegister && <Field label="Імʼя" name="name" autoComplete="name" required />}
            <Field label="Електронна пошта" name="email" type="email" autoComplete="email" required />
            <Field
              label="Пароль"
              name="password"
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              minLength={isRegister ? 8 : undefined}
              hint={isRegister ? 'Щонайменше 8 символів' : undefined}
              required
            />
            <ErrorText error={submit.error} />
            <Button type="submit" className="w-full" disabled={submit.isPending}>
              {isRegister ? 'Зареєструватися' : 'Увійти'}
            </Button>
          </form>

          <p className="mt-6 text-sm text-muted">
            {isRegister ? 'Вже маєте обліковий запис? ' : 'Ще немає облікового запису? '}
            <Link className="font-semibold text-accent hover:underline" to={isRegister ? '/login' : '/register'}>
              {isRegister ? 'Увійти' : 'Зареєструватися'}
            </Link>
          </p>
        </div>
      </main>

      <div className="absolute right-3 top-3">
        <ThemeToggle />
      </div>
    </div>
  )
}
