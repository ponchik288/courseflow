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
  sourceOrder: SourceOrder
}

export type SourceOrder = 'CITATION' | 'ALPHABET'
export type SourceType = 'ARTICLE' | 'BOOK' | 'WEBSITE' | 'OTHER'

export const SOURCE_TYPES: Record<SourceType, string> = {
  ARTICLE: 'Стаття',
  BOOK: 'Книга',
  WEBSITE: 'Електронний ресурс',
  OTHER: 'Інше',
}

/** Поля джерела, які заповнює користувач або повертає пошук. */
export interface SourceFields {
  type: SourceType
  title: string
  /** Автори у вигляді «Прізвище І. Б.». */
  authors: string[]
  year: number | null
  container: string
  volume: string
  issue: string
  pages: string
  city: string
  publisher: string
  doi: string | null
  url: string | null
}

export interface Source extends SourceFields {
  id: string
  accessedAt: string | null
  note: string
  /** Номер у списку використаних джерел. */
  number: number
  /** Готовий бібліографічний опис за ДСТУ 8302:2015. */
  reference: string
  /** Розділи, в тексті яких є посилання на джерело. */
  citedIn: Pick<OutlineNode, 'id' | 'kind' | 'number' | 'title'>[]
}

export interface SourcesResponse {
  order: SourceOrder
  sources: Source[]
}

/** Результат пошуку в Crossref; existingId заповнений, якщо публікація вже є в бібліотеці. */
export interface FoundSource extends SourceFields {
  existingId: string | null
}

/** Дані для нумерації посилань у редакторі, див. server/src/lib/citations.ts. */
export interface CitationContext {
  mode: SourceOrder
  before: string[]
  rest: string[]
}

export interface OutlineNode {
  id: string
  parentId: string | null
  kind: string
  title: string
  number: string | null
  weight: number
  completed: boolean
  progress: number
  /** Обсяг тексту розділу в знаках із пробілами. */
  charCount: number
  children: OutlineNode[]
}

export type CaptionKind = 'figure' | 'table' | 'listing'
export type CaptionCounts = Record<CaptionKind, number>

/** З якого номера починаються рисунки, таблиці й лістинги в розділі. */
export interface CaptionNumbering {
  prefix: string | null
  before: CaptionCounts
  elsewhere: CaptionCounts
}

export interface SectionDetails {
  id: string
  kind: string
  title: string
  number: string | null
  hint: string
  /** Документ редактора у форматі JSON або null, якщо текст ще не писали. */
  content: unknown
  completed: boolean
}

export interface SectionResponse {
  section: SectionDetails
  numbering: CaptionNumbering | null
  citations: CitationContext
}

/** Завантажує зображення для рисунка й повертає адресу, за якою воно доступне. */
export async function uploadImage(projectId: string, file: File): Promise<{ id: string; url: string }> {
  let res: Response
  try {
    res = await fetch(`/api/projects/${projectId}/images`, {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file,
    })
  } catch {
    throw new ApiError(0, 'Немає зʼєднання із сервером. Перевірте мережу й спробуйте ще раз.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Не вдалося завантажити зображення')
  return data.image
}

export interface ProjectDetails extends ProjectSummary {
  outline: OutlineNode[]
}
