export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: options.method ?? 'GET',
    headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Сервер недоступний. Спробуйте пізніше.')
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
  children: OutlineNode[]
}

export interface ProjectDetails extends ProjectSummary {
  outline: OutlineNode[]
}

export function daysLeft(deadline: string | null): string | null {
  if (!deadline) return null
  const days = Math.ceil((new Date(deadline).getTime() - Date.now()) / 86_400_000)
  if (days < 0) return 'термін минув'
  if (days === 0) return 'термін сьогодні'
  return `${days} дн. до терміну`
}
