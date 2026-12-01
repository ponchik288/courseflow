import { readingOrder, type FlatSection } from './outline'
import { orderSources, type ReferenceSource } from './reference'

export type SourceOrder = 'CITATION' | 'ALPHABET'

type CitingSection = FlatSection & { citedSources: string[] }
type OrderedSource = Pick<ReferenceSource, 'authors' | 'title'> & { id: string; createdAt: Date }

/**
 * Дані, з яких редактор розділу сам обчислює номери посилань під час набору тексту.
 * У режимі CITATION номер джерела залежить від місця першого згадування:
 *   before — джерела, вже згадані в попередніх частинах роботи;
 *   rest   — решта джерел у тому порядку, який вони мали б без посилань цього розділу.
 * Редактор ставить між ними джерела, згадані в самому розділі.
 * У режимі ALPHABET порядок від тексту не залежить: before порожній, rest — увесь список.
 */
export interface CitationContext {
  mode: SourceOrder
  before: string[]
  rest: string[]
}

/** Усі згадані в роботі джерела в порядку першого згадування. */
export function citedInOrder(sections: CitingSection[]): string[] {
  return [...new Set(readingOrder(sections).flatMap((section) => section.citedSources))]
}

/** Номер кожного джерела у списку використаних джерел. */
export function numberSources<T extends OrderedSource>(sources: T[], sections: CitingSection[], mode: SourceOrder): T[] {
  return orderSources(sources, citedInOrder(sections), mode)
}

/**
 * Текст посилання за вимогами до курсової: «[1]», «[4,8,10]», «[4, с. 35]».
 * Сторінки вказуються лише для одного джерела. Видалене джерело позначається знаком питання.
 * Те саме правило діє в редакторі (client/src/editor/citationNumbers.ts).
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

export function citationContext(
  sections: CitingSection[],
  sources: OrderedSource[],
  sectionId: string,
  mode: SourceOrder,
): CitationContext {
  if (mode === 'ALPHABET') {
    return { mode, before: [], rest: orderSources(sources, [], mode).map((source) => source.id) }
  }
  const existing = new Set(sources.map((source) => source.id))
  const ordered = readingOrder(sections)
  const index = ordered.findIndex((section) => section.id === sectionId)
  const cited = (list: CitingSection[]) => [...new Set(list.flatMap((section) => section.citedSources))]

  // Посилання на видалені джерела номера не отримують, тому відсіюються.
  const before = cited(ordered.slice(0, Math.max(index, 0))).filter((id) => existing.has(id))
  const after = cited(ordered.slice(index + 1))
  const rest = orderSources(sources, [...before, ...after], mode)
    .map((source) => source.id)
    .filter((id) => !before.includes(id))
  return { mode, before, rest }
}
