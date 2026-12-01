import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, PROJECT_TYPES } from '../api'
import { Button, Card, ErrorText, Field, inputClass } from '../components/ui'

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
    <>
      <h1 className="text-2xl font-semibold">Нова робота</h1>
      <Card className="mt-6">
        <form onSubmit={onSubmit} className="space-y-4">
          <label className="block text-sm font-medium">
            Тема роботи
            <textarea
              name="topic"
              rows={2}
              required
              minLength={5}
              className={`mt-1 font-normal ${inputClass}`}
            />
          </label>
          <label className="block text-sm font-medium">
            Тип роботи
            <select name="type" className={`mt-1 font-normal ${inputClass}`}>
              {Object.entries(PROJECT_TYPES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <Field label="Університет" name="university" />
          <Field label="Факультет" name="faculty" />
          <Field label="Науковий керівник" name="supervisor" placeholder="Прізвище, імʼя, по батькові" />
          <Field label="Запланований термін завершення" name="deadline" type="date" />
          <ErrorText error={create.error} />
          <Button type="submit" disabled={create.isPending}>
            Створити роботу
          </Button>
        </form>
      </Card>
    </>
  )
}
