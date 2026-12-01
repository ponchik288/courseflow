import { normalizeDoi, type SourceType } from './reference'

/** Запис бібліографічної бази Crossref (лише поля, які використовує застосунок). */
export interface CrossrefItem {
  DOI?: string
  URL?: string
  type?: string
  title?: string[]
  author?: { given?: string; family?: string; name?: string }[]
  issued?: { 'date-parts'?: (number | null)[][] }
  'container-title'?: string[]
  volume?: string
  issue?: string
  page?: string
  publisher?: string
  'publisher-location'?: string
}

/** Джерело у вигляді, готовому до збереження в бібліотеці роботи. */
export interface FoundSource {
  type: SourceType
  title: string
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

/** Зовнішній сервіс недоступний або відповів помилкою. Маршрути перетворюють це на відповідь 502. */
export class ExternalServiceError extends Error {}

/** Публікацію з таким DOI не знайдено. */
export class NotFoundError extends Error {}

/** Адресу можна замінити змінною середовища: наскрізні тести підставляють локальну заглушку. */
const API = process.env.CROSSREF_URL ?? 'https://api.crossref.org/works'
const TIMEOUT_MS = 8000
const FIELDS = 'DOI,URL,type,title,author,issued,container-title,volume,issue,page,publisher,publisher-location'

const TYPES: Record<string, SourceType> = {
  'journal-article': 'ARTICLE',
  'proceedings-article': 'ARTICLE',
  'book-chapter': 'ARTICLE',
  'posted-content': 'ARTICLE',
  book: 'BOOK',
  monograph: 'BOOK',
  'edited-book': 'BOOK',
  'reference-book': 'BOOK',
}

/** «John Robert» → «J. R.», «Jean-Paul» → «J.-P.». */
function initials(given: string): string {
  return given
    .split(/\s+/)
    .filter(Boolean)
    .map((word) =>
      word
        .split('-')
        .filter(Boolean)
        .map((part) => `${part[0].toUpperCase()}.`)
        .join('-'),
    )
    .join(' ')
}

/** Імʼя автора у вигляді «Прізвище І. Б.», як вимагає бібліографічний опис. */
function authorName(author: NonNullable<CrossrefItem['author']>[number]): string {
  if (!author.family) return author.name?.trim() ?? ''
  return author.given ? `${author.family.trim()} ${initials(author.given)}` : author.family.trim()
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** «&amp;» → «&», «&#8211;» → «–». Невідомі сутності лишаються як є. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? match
    const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
    const valid = point > 0 && point <= 0x10ffff && (point < 0xd800 || point > 0xdfff)
    return valid ? String.fromCodePoint(point) : match
  })
}

/**
 * Прибирає з назви розмітку на кшталт <i>…</i> та сутності HTML («&amp;»),
 * які трапляються в даних Crossref. Спершу теги, потім сутності: інакше «a &lt; b» втратив би текст.
 */
function plain(text: string | undefined): string {
  return decodeEntities((text ?? '').replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim()
}

/** Перетворює запис Crossref на джерело бібліотеки. Повертає null, якщо запис без назви. */
export function normalizeCrossrefItem(item: CrossrefItem): FoundSource | null {
  const title = plain(item.title?.[0])
  if (!title) return null
  return {
    type: TYPES[item.type ?? ''] ?? 'OTHER',
    title,
    authors: (item.author ?? []).map(authorName).filter(Boolean),
    year: item.issued?.['date-parts']?.[0]?.[0] ?? null,
    container: plain(item['container-title']?.[0]),
    volume: item.volume ?? '',
    issue: item.issue ?? '',
    pages: item.page ?? '',
    city: plain(item['publisher-location']),
    publisher: plain(item.publisher),
    doi: item.DOI ? normalizeDoi(item.DOI) : null,
    url: item.URL ?? null,
  }
}

async function request<T>(url: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      // Crossref просить клієнтів називати себе; особистих даних у заголовку немає.
      headers: { 'User-Agent': 'CourseFlow/1.0 (student coursework tool)', Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    throw new ExternalServiceError('Crossref не відповідає', { cause: error })
  }
  if (response.status === 404) throw new NotFoundError()
  if (!response.ok) throw new ExternalServiceError(`Crossref відповів кодом ${response.status}`)
  return (await response.json()) as T
}

/** Пошук публікацій за назвою, автором чи ключовими словами. */
export async function searchCrossref(query: string, rows = 10): Promise<FoundSource[]> {
  const url = `${API}?query.bibliographic=${encodeURIComponent(query)}&rows=${rows}&select=${FIELDS}`
  const data = await request<{ message: { items: CrossrefItem[] } }>(url)
  return data.message.items.flatMap((item) => normalizeCrossrefItem(item) ?? [])
}

/** Метадані однієї публікації за її DOI. */
export async function fetchByDoi(doi: string): Promise<FoundSource> {
  const data = await request<{ message: CrossrefItem }>(`${API}/${encodeURIComponent(normalizeDoi(doi))}`)
  const source = normalizeCrossrefItem(data.message)
  if (!source) throw new NotFoundError()
  return source
}

/** Чи схожий рядок на DOI: «10.1000/xyz», з префіксом doi: або адресою doi.org. */
export function looksLikeDoi(text: string): boolean {
  return /^10\.\d{4,9}\/\S+$/.test(normalizeDoi(text))
}
