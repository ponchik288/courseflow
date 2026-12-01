import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  api,
  type FoundSource,
  type OutlineNode,
  type ProjectDetails,
  type ProjectSummary,
  type SourceOrder,
  type SourcesResponse,
} from './api'
import { reorderOutline } from './sections'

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

export interface NewSection {
  kind: 'CHAPTER' | 'SUBSECTION' | 'APPENDIX'
  parentId: string | null
  title: string
}

/** Зміни структури роботи: додавання, перейменування, видалення й переміщення розділів. */
export function useStructureMutations(projectId: string | undefined) {
  const queryClient = useQueryClient()
  const base = `/projects/${projectId}/sections`
  const detailKey = ['projects', projectId]
  // Номери розділів обчислює сервер, тому після кожної зміни структура перезавантажується.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['projects'] })

  const create = useMutation({
    mutationFn: (body: NewSection) => api(base, { method: 'POST', body }),
    onSettled: refresh,
  })

  const rename = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      api(`${base}/${id}`, { method: 'PATCH', body: { title } }),
    onSettled: refresh,
  })

  const remove = useMutation({
    mutationFn: (id: string) => api(`${base}/${id}`, { method: 'DELETE' }),
    onSettled: refresh,
  })

  const reorder = useMutation({
    mutationFn: (ids: string[]) => api(`${base}/reorder`, { method: 'POST', body: { ids } }),
    // Оптимістичне оновлення: розділ лишається там, де його відпустили, а не стрибає назад
    // на час запиту. Якщо сервер відхилить зміну, повертається попередній порядок.
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: detailKey })
      const previous = queryClient.getQueryData<ProjectDetails>(detailKey)
      if (previous) {
        queryClient.setQueryData<ProjectDetails>(detailKey, {
          ...previous,
          outline: reorderOutline(previous.outline, ids),
        })
      }
      return { previous }
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) queryClient.setQueryData(detailKey, context.previous)
    },
    onSettled: refresh,
  })

  return { create, rename, remove, reorder }
}

/** Бібліотека джерел роботи в порядку списку використаних джерел. */
export function useSources(projectId: string | undefined) {
  return useQuery({
    queryKey: ['projects', projectId, 'sources'],
    queryFn: () => api<SourcesResponse>(`/projects/${projectId}/sources`),
    enabled: Boolean(projectId),
  })
}

/** Зміни бібліотеки джерел. Після кожної оновлюється і список джерел, і лічильник на огляді роботи. */
export function useSourceMutations(projectId: string | undefined) {
  const queryClient = useQueryClient()
  const base = `/projects/${projectId}/sources`
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['projects'] })

  const add = useMutation({
    mutationFn: (body: Record<string, unknown>) => api(base, { method: 'POST', body }),
    onSuccess: refresh,
  })
  const addByDoi = useMutation({
    mutationFn: (doi: string) => api(`${base}/doi`, { method: 'POST', body: { doi } }),
    onSuccess: refresh,
  })
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
      api(`${base}/${id}`, { method: 'PATCH', body }),
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: (id: string) => api(`${base}/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  })
  const search = useMutation({
    mutationFn: async (query: string) =>
      (await api<{ results: FoundSource[] }>(`${base}/search?q=${encodeURIComponent(query)}`)).results,
  })
  const setOrder = useMutation({
    mutationFn: (sourceOrder: SourceOrder) => api(`/projects/${projectId}`, { method: 'PATCH', body: { sourceOrder } }),
    onSuccess: refresh,
  })

  return { add, addByDoi, update, remove, search, setOrder }
}
