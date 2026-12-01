import { normalizeDoi } from './reference'

export interface DuplicateCandidate {
  title: string
  doi?: string | null
  year?: number | null
}

/** Нижній регістр без розділових знаків і зайвих пробілів: «Clean Code: A Handbook» → «clean code a handbook». */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Коефіцієнт Жаккара для множин слів двох назв: частка спільних слів серед усіх. */
export function titleSimilarity(a: string, b: string): number {
  const first = new Set(normalizeTitle(a).split(' ').filter(Boolean))
  const second = new Set(normalizeTitle(b).split(' ').filter(Boolean))
  if (first.size === 0 || second.size === 0) return 0
  let common = 0
  for (const word of first) if (second.has(word)) common += 1
  return common / (first.size + second.size - common)
}

/** Поріг схожості назв, вище якого джерела вважаються одним виданням. */
const SIMILARITY_THRESHOLD = 0.85

/**
 * Шукає в бібліотеці джерело, яке збігається з новим:
 *  1) якщо DOI є в обох — вирішує лише він: однаковий означає те саме видання,
 *     різний — різні видання, навіть коли назви однакові;
 *  2) інакше порівнюються назви: вони мають збігатися після нормалізації або бути
 *     дуже схожими, а роки видання не повинні суперечити одне одному.
 * Схожість ловить записи, що відрізняються підзаголовком чи розділовими знаками.
 */
export function findDuplicate<T extends DuplicateCandidate>(candidate: DuplicateCandidate, existing: T[]): T | null {
  const doi = candidate.doi ? normalizeDoi(candidate.doi) : null
  const title = normalizeTitle(candidate.title)

  for (const source of existing) {
    if (doi && source.doi) {
      if (normalizeDoi(source.doi) === doi) return source
      continue
    }
    const yearsAgree = !candidate.year || !source.year || candidate.year === source.year
    if (!yearsAgree) continue
    if (title && normalizeTitle(source.title) === title) return source
    if (titleSimilarity(candidate.title, source.title) >= SIMILARITY_THRESHOLD) return source
  }
  return null
}
