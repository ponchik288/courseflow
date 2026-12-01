import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type OutlineNode, type ProjectDetails, type ProjectSummary } from './api'

/** Усі роботи користувача. Ключ ['projects'] є префіксом для ключів окремих робіт. */
export function useProjects() {
  return useQuery({
    queryKey: ['projects'],
    queryFn: async () => (await api<{ projects: ProjectSummary[] }>('/projects')).projects,
  })
}

export function useProject(id: string | undefined) {
  return useQuery({
    queryKey: ['projects', id],
    queryFn: async () => (await api<{ project: ProjectDetails }>(`/projects/${id}`)).project,
    enabled: Boolean(id),
  })
}

/** Позначає розділ завершеним або знімає позначку й оновлює прогрес у всіх списках. */
export function useToggleSection(projectId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (section: Pick<OutlineNode, 'id' | 'completed'>) =>
      api(`/projects/${projectId}/sections/${section.id}`, {
        method: 'PATCH',
        body: { completed: !section.completed },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects'] }),
  })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      // Спершу оновлюємо наявний запит ['me']: саме на нього підписана захищена частина застосунку,
      // тож вона одразу переходить на сторінку входу. Якщо замість цього очистити весь кеш,
      // підписка лишиться на видаленому запиті й перехід не відбудеться.
      queryClient.setQueryData(['me'], null)
      // Дані попереднього користувача не мають лишатися в памʼяті браузера.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' })
    },
  })
}
