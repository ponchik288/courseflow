import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, PROJECT_TYPES } from '../api'
import { inputClass } from '../components/styles'
import { Button, Card, ErrorText, Field } from '../components/ui'

export function NewProject() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ project: { id: string } }>('/projects', { method: 'POST', body }),
    onSuccess: ({ project }) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      navigate(`/projects/${project.id}`)
    },
  })

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    create.mutate({ ...data, deadline: data.deadline || null })
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-extrabold md:text-3xl">Нова робота</h1>
      <p className="mt-1 text-sm text-muted">
        Після створення робота отримає структуру з усіма обовʼязковими частинами. Решту полів можна заповнити пізніше.
      </p>

      <Card className="mt-6 p-5 sm:p-6">
        <form onSubmit={onSubmit} className="space-y-5">
          <label className="block">
            <span className="text-sm font-semibold">Тема роботи</span>
            <textarea
              name="topic"
              rows={3}
              required
              minLength={5}
              placeholder="Наприклад: Розробка програми для підтримки процесу написання курсової роботи"
              className={`mt-1.5 resize-y ${inputClass}`}
            />
          </label>

          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-semibold">Тип роботи</span>
              <select name="type" className={`mt-1.5 ${inputClass}`}>
                {Object.entries(PROJECT_TYPES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Термін завершення" name="deadline" type="date" />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Університет" name="university" placeholder="ЛНУ імені Івана Франка" />
            <Field label="Факультет" name="faculty" placeholder="Електроніки та компʼютерних технологій" />
          </div>

          <Field label="Науковий керівник" name="supervisor" placeholder="Прізвище, імʼя, по батькові" />

          <ErrorText error={create.error} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => navigate('/dashboard')}>
              Скасувати
            </Button>
            <Button type="submit" disabled={create.isPending}>
              Створити роботу
            </Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
