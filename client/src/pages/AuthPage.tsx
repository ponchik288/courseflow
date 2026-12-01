import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { api, type User } from '../api'
import { useMe } from '../auth'
import { Button, Card, ErrorText, Field } from '../components/ui'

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
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <h1 className="text-xl font-semibold">CourseFlow</h1>
        <p className="mt-1 text-sm text-slate-500">
          {isRegister ? 'Створіть обліковий запис' : 'Увійдіть, щоб продовжити роботу'}
        </p>
        <form key={mode} onSubmit={onSubmit} className="mt-5 space-y-4">
          {isRegister && <Field label="Імʼя" name="name" autoComplete="name" required />}
          <Field label="Електронна пошта" name="email" type="email" autoComplete="email" required />
          <Field
            label="Пароль"
            name="password"
            type="password"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            minLength={isRegister ? 8 : undefined}
            required
          />
          <ErrorText error={submit.error} />
          <Button type="submit" className="w-full" disabled={submit.isPending}>
            {isRegister ? 'Зареєструватися' : 'Увійти'}
          </Button>
        </form>
        <p className="mt-4 text-sm text-slate-500">
          {isRegister ? 'Вже маєте обліковий запис? ' : 'Ще немає облікового запису? '}
          <Link
            className="text-indigo-600 hover:underline dark:text-indigo-400"
            to={isRegister ? '/login' : '/register'}
          >
            {isRegister ? 'Увійти' : 'Зареєструватися'}
          </Link>
        </p>
      </Card>
    </div>
  )
}
