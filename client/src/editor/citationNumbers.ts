import type { CitationContext } from '../api'

/**
 * Номери джерел для розділу, який зараз редагують.
 * Якщо список складається за порядком згадування, номер залежить від тексту:
 * спершу йдуть джерела з попередніх частин роботи, потім згадані в цьому розділі
 * (у порядку появи), далі решта. В алфавітному списку порядок від тексту не залежить.
 * Сервер за тим самим правилом нумерує список використаних джерел, тож номери збігаються.
 */
export function citationNumbers(context: CitationContext, citedHere: string[]): Map<string, number> {
  const known = new Set([...context.before, ...context.rest])
  // Посилання на видалене джерело номера не отримує.
  const local = context.mode === 'ALPHABET' ? [] : citedHere.filter((id) => known.has(id))
  const order = [...new Set([...context.before, ...local, ...context.rest])]
  return new Map(order.map((id, index) => [id, index + 1]))
}

/**
 * Текст посилання за вимогами до курсової: «[1]», «[4,8,10]», «[4, с. 35]».
 * Сторінки вказуються лише для одного джерела. Видалене джерело позначається знаком питання.
 */
export function citationLabel(sourceIds: string[], pages: string, numbers: Map<string, number>): string {
  const found = sourceIds
    .map((id) => numbers.get(id))
    .filter((number): number is number => number !== undefined)
    .sort((a, b) => a - b)
  const missing = sourceIds.length - found.length
  const list = [...found.map(String), ...Array<string>(missing).fill('?')].join(',')
  return pages.trim() && sourceIds.length === 1 ? `[${list}, с. ${pages.trim()}]` : `[${list}]`
}

/** Чи є серед джерел посилання видалені. */
export function hasMissingSource(sourceIds: string[], numbers: Map<string, number>): boolean {
  return sourceIds.length === 0 || sourceIds.some((id) => !numbers.has(id))
}
