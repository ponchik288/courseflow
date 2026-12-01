import { buildOutline, type FlatSection, type OutlineNode } from './outline'

export type CaptionKind = 'figure' | 'table' | 'listing'
export type CaptionCounts = Record<CaptionKind, number>

/** Кількість підписів у розділі, збережена разом із його вмістом. */
export interface SectionCaptionCounts {
  figureCount: number
  tableCount: number
  listingCount: number
}

export interface CaptionNumbering {
  /** Номер розділу або літера додатка, в межах якого йде нумерація; null — частина без номера. */
  prefix: string | null
  /** Скільки підписів кожного виду стоїть у цьому ж розділі перед поточною частиною. */
  before: CaptionCounts
  /** Скільки підписів кожного виду є в усій роботі поза поточною частиною. */
  elsewhere: CaptionCounts
}

const CAPTION_WORDS: Record<CaptionKind, string> = {
  figure: 'Рис.',
  table: 'Таблиця',
  listing: 'Лістинг',
}

const zero = (): CaptionCounts => ({ figure: 0, table: 0, listing: 0 })

function add(target: CaptionCounts, section: SectionCaptionCounts) {
  target.figure += section.figureCount
  target.table += section.tableCount
  target.listing += section.listingCount
}

/**
 * Визначає, з якого номера починаються рисунки, таблиці й лістинги в заданій частині роботи.
 * За вимогами нумерація йде послідовно в межах розділу («Рис. 2.1», «Таблиця 1.3»),
 * тому рахуються підписи всіх частин того самого розділу, що стоять раніше в порядку читання.
 */
export function captionNumbering<T extends FlatSection & SectionCaptionCounts>(
  sections: T[],
  sectionId: string,
): CaptionNumbering | null {
  const target = sections.find((section) => section.id === sectionId)
  if (!target) return null

  const elsewhere = zero()
  for (const section of sections) if (section.id !== sectionId) add(elsewhere, section)

  for (const root of buildOutline(sections)) {
    const before = zero()
    let found = false
    // Обхід у порядку читання: спершу власний текст розділу, потім його підрозділи.
    const walk = (node: OutlineNode<T>) => {
      if (found) return
      if (node.id === sectionId) {
        found = true
        return
      }
      add(before, node)
      node.children.forEach(walk)
    }
    walk(root)
    if (found) return { prefix: root.number, before, elsewhere }
  }
  return null
}

/**
 * Підпис до рисунка, таблиці чи лістингу: «Рис. 2.1», «Таблиця 1.3», «Лістинг А.2».
 * Єдину в роботі таблицю або лістинг вимоги приписують позначати без номера розділу:
 * «Таблиця 1», «Лістинг 1».
 */
export function captionLabel(kind: CaptionKind, prefix: string | null, index: number, totalInWork: number): string {
  const word = CAPTION_WORDS[kind]
  if (kind !== 'figure' && totalInWork === 1) return `${word} 1`
  return prefix ? `${word} ${prefix}.${index}` : `${word} ${index}`
}
