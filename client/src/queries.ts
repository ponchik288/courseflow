import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  api,
  type FoundSource,
  type Insights,
  type OutlineNode,
  type ExportInfo,
  type ProjectDetails,
  type ProjectSummary,
  type ReviewResponse,
  type SourceOrder,
  type SourcesResponse,
  type Task,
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

/** Параметри роботи, які можна змінити після створення. */
export function useUpdateProject(projectId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api(`/projects/${projectId}`, { method: 'PATCH', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects'] }),
  })
}

/** Вага розділу у формулі готовності. Після зміни перераховуються готовність і очікуваний обсяг усіх частин. */
export function useSetWeight(projectId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, weight }: { id: string; weight: number }) =>
      api(`/projects/${projectId}/sections/${id}`, { method: 'PATCH', body: { weight } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects'] }),
  })
}

/** Зауваження автоматичної перевірки готовності. */
export function useReview(projectId: string | undefined) {
  return useQuery({
    queryKey: ['projects', projectId, 'review'],
    queryFn: () => api<ReviewResponse>(`/projects/${projectId}/review`),
    enabled: Boolean(projectId),
  })
}

/** Додає знайдені в тексті скорочення до переліку умовних позначень. */
export function useAddToGlossary(projectId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (terms: string[]) =>
      api<{ added: number; sectionId: string }>(`/projects/${projectId}/review/glossary`, { method: 'POST', body: { terms } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects'] }),
  })
}

/** Обсяг документа, стан перевірки та правила оформлення для сторінки експорту. */
export function useExportInfo(projectId: string | undefined) {
  return useQuery({
    queryKey: ['projects', projectId, 'export'],
    queryFn: () => api<ExportInfo>(`/projects/${projectId}/export`),
    enabled: Boolean(projectId),
  })
}

/** Кроки календарного плану та власні завдання. */
export function useTasks(projectId: string | undefined) {
  return useQuery({
    queryKey: ['projects', projectId, 'tasks'],
    queryFn: async () => (await api<{ tasks: Task[] }>(`/projects/${projectId}/tasks`)).tasks,
    enabled: Boolean(projectId),
  })
}

/** Темп роботи та поради «що робити далі». */
export function useInsights(projectId: string | undefined) {
  return useQuery({
    queryKey: ['projects', projectId, 'insights'],
    queryFn: () => api<Insights>(`/projects/${projectId}/insights`),
    enabled: Boolean(projectId),
  })
}

/**
 * Зміни завдань і плану. Позначка кроку плану змінює і позначку розділу, тому після
 * кожної зміни оновлюються всі дані роботи: структура, готовність, темп і поради.
 */
export function useTaskMutations(projectId: string | undefined) {
  const queryClient = useQueryClient()
  const base = `/projects/${projectId}/tasks`
  const listKey = ['projects', projectId, 'tasks']
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['projects'] })

  const add = useMutation({
    mutationFn: (body: { title: string; dueDate: string }) => api(base, { method: 'POST', body }),
    onSuccess: refresh,
  })
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; title?: string; dueDate?: string; done?: boolean }) =>
      api(`${base}/${id}`, { method: 'PATCH', body }),
    // Позначка зʼявляється одразу, не чекаючи відповіді сервера.
    onMutate: async ({ id, dueDate, ...changes }) => {
      await queryClient.cancelQueries({ queryKey: listKey })
      const previous = queryClient.getQueryData<Task[]>(listKey)
      if (previous) {
        // Порожній рядок із поля дати означає «без терміну».
        const patch = dueDate === undefined ? changes : { ...changes, dueDate: dueDate || null }
        queryClient.setQueryData<Task[]>(
          listKey,
          previous.map((task) => (task.id === id ? { ...task, ...patch } : task)),
        )
      }
      return { previous }
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(listKey, context.previous)
    },
    onSettled: refresh,
  })
  const remove = useMutation({
    mutationFn: (id: string) => api(`${base}/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  })
  const generate = useMutation({
    mutationFn: () => api(`${base}/plan`, { method: 'POST' }),
    onSuccess: refresh,
  })
  const replan = useMutation({
    mutationFn: () => api(`${base}/replan`, { method: 'POST' }),
    onSuccess: refresh,
  })
  const reorder = useMutation({
    mutationFn: (ids: string[]) => api(`${base}/reorder`, { method: 'POST', body: { ids } }),
    // Крок лишається там, де його відпустили; терміни оновляться після відповіді сервера.
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: listKey })
      const previous = queryClient.getQueryData<Task[]>(listKey)
      if (previous) {
        const byId = new Map(previous.map((task) => [task.id, task]))
        const planned = ids.flatMap((id) => byId.get(id) ?? [])
        queryClient.setQueryData<Task[]>(listKey, [...planned, ...previous.filter((task) => !task.planned)])
      }
      return { previous }
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) queryClient.setQueryData(listKey, context.previous)
    },
    onSettled: refresh,
  })

  return { add, update, remove, generate, replan, reorder }
}
