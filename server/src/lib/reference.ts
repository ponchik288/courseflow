export type SourceType = 'ARTICLE' | 'BOOK' | 'WEBSITE' | 'OTHER'

/** Поля джерела, потрібні для бібліографічного опису. */
export interface ReferenceSource {
  type: SourceType
  title: string
  /** Автори у вигляді «Прізвище І. Б.». */
  authors: string[]
  year: number | null
  /** Журнал, збірник або назва сайту. */
  container: string
  volume: string
  issue: string
  /** Діапазон сторінок статті або загальна кількість сторінок книги. */
  pages: string
  city: string
  publisher: string
  doi: string | null
  url: string | null
  accessedAt: Date | null
}

/** Скорочення залежать від мови джерела: «Т. 5, № 3. С. 12–20» або «Vol. 5, No 3. P. 12–20». */
const LABELS = {
  uk: { volume: 'Т.', issue: '№', pages: 'С.', total: 'с.', etAl: 'та ін.' },
  en: { volume: 'Vol.', issue: 'No', pages: 'P.', total: 'p.', etAl: 'et al.' },
}

/** Мову джерела визначаємо за назвою: є кирилиця — описуємо українськими скороченнями. */
function labelsFor(source: ReferenceSource) {
  return /[а-яґєії]/i.test(source.title) ? LABELS.uk : LABELS.en
}

/** Додає крапку в кінці частини опису, якщо її там ще немає. */
function sentence(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  return /[.?!]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

/** «12-20» → «12–20»: у діапазонах сторінок ставлять коротке тире. */
function pageRange(pages: string): string {
  return pages.trim().replace(/\s*[-—–]\s*/g, '–')
}

function formatDate(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, '0')
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  return `${day}.${month}.${date.getUTCFullYear()}`
}

/** «10.1000/XYZ», «doi:10.1000/xyz», «https://doi.org/10.1000/xyz» → «10.1000/xyz». */
export function normalizeDoi(doi: string): string {
  return doi
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, '')
    .replace(/^doi:\s*/, '')
}

/**
 * Бібліографічний опис джерела за ДСТУ 8302:2015 для списку використаних джерел.
 *
 *  Книга:   Автор І. Б. Назва : відомості. Місто : Видавництво, Рік. 320 с.
 *  Стаття:  Автор І. Б. Назва статті. Назва журналу. Рік. Т. 1, № 2. С. 10–20. DOI: …
 *  Сайт:    Назва сторінки. Назва сайту. URL: … (дата звернення: 01.12.2026).
 *
 * До трьох авторів наводяться всі; якщо їх більше — перші три і «та ін.».
 */
export function formatReference(source: ReferenceSource): string {
  const labels = labelsFor(source)
  const parts: string[] = []

  const authors = source.authors.map((author) => author.trim()).filter(Boolean)
  if (authors.length > 0) {
    const shown = authors.length > 3 ? `${authors.slice(0, 3).join(', ')} ${labels.etAl}` : authors.join(', ')
    parts.push(sentence(shown))
  }

  parts.push(sentence(source.title.replace(/[.\s]+$/, '')))

  if (source.type === 'ARTICLE' || source.type === 'WEBSITE') {
    if (source.container) parts.push(sentence(source.container))
  }

  if (source.type === 'ARTICLE') {
    if (source.year) parts.push(`${source.year}.`)
    const issue = [
      source.volume && `${labels.volume} ${source.volume}`,
      source.issue && `${labels.issue} ${source.issue}`,
    ].filter(Boolean)
    if (issue.length > 0) parts.push(`${issue.join(', ')}.`)
    if (source.pages) parts.push(`${labels.pages} ${pageRange(source.pages)}.`)
  } else if (source.type !== 'WEBSITE') {
    // Книга чи інше видання: «Місто : Видавництво, Рік.»
    const place = [source.city, source.publisher].filter(Boolean).join(' : ')
    const imprint = [place, source.year ? String(source.year) : ''].filter(Boolean).join(', ')
    if (imprint) parts.push(`${imprint}.`)
    if (source.pages) parts.push(`${pageRange(source.pages)} ${labels.total}`)
  }

  if (source.doi) {
    parts.push(`DOI: https://doi.org/${normalizeDoi(source.doi)}.`)
  } else if (source.url) {
    const accessed = source.accessedAt ? ` (дата звернення: ${formatDate(source.accessedAt)})` : ''
    parts.push(`URL: ${source.url}${accessed}.`)
  }

  return parts.filter(Boolean).join(' ')
}

/** Ключ для алфавітного списку: прізвище першого автора, а якщо авторів немає — назва. */
function sortKey(source: Pick<ReferenceSource, 'authors' | 'title'>): string {
  return (source.authors[0] ?? source.title).trim().toLowerCase()
}

/**
 * Порядок джерел у списку використаних джерел.
 *  CITATION — у порядку першого згадування в тексті; джерела без посилань ідуть у кінці.
 *  ALPHABET — за алфавітом: спершу кирилицею, потім латиницею.
 */
export function orderSources<T extends Pick<ReferenceSource, 'authors' | 'title'> & { id: string; createdAt: Date }>(
  sources: T[],
  citedInOrder: string[],
  mode: 'CITATION' | 'ALPHABET',
): T[] {
  if (mode === 'ALPHABET') {
    const latin = (source: T) => (/^[a-z]/.test(sortKey(source)) ? 1 : 0)
    return [...sources].sort((a, b) => latin(a) - latin(b) || sortKey(a).localeCompare(sortKey(b), 'uk'))
  }
  const byId = new Map(sources.map((source) => [source.id, source]))
  const cited = [...new Set(citedInOrder)].flatMap((id) => byId.get(id) ?? [])
  const citedIds = new Set(cited.map((source) => source.id))
  const rest = sources
    .filter((source) => !citedIds.has(source.id))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  return [...cited, ...rest]
}
