export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Подія на випадок, коли сесія завершилася посеред роботи: застосунок повертає на сторінку входу. */
export const UNAUTHORIZED_EVENT = 'cf:unauthorized'

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError(0, 'Немає зʼєднання із сервером. Перевірте мережу й спробуйте ще раз.')
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    throw new ApiError(res.status, data?.error ?? 'Сервер недоступний. Спробуйте пізніше.')
  }
  return data as T
}

export interface User {
  id: string
  name: string
  email: string
}

export type ProjectType = 'COURSEWORK' | 'BACHELOR' | 'MASTER'

export const PROJECT_TYPES: Record<ProjectType, string> = {
  COURSEWORK: 'Курсова робота',
  BACHELOR: 'Бакалаврська робота',
  MASTER: 'Магістерська робота',
}

export interface ProjectSummary {
  id: string
  topic: string
  type: ProjectType
  university: string
  faculty: string
  supervisor: string
  deadline: string | null
  archived: boolean
  progress: number
  sourcesCount: number
}

export interface OutlineNode {
  id: string
  kind: string
  title: string
  number: string | null
  weight: number
  completed: boolean
  progress: number
  children: OutlineNode[]
}

export interface ProjectDetails extends ProjectSummary {
  outline: OutlineNode[]
}
