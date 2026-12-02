import { describe, expect, it } from 'vitest'
import type { CitationContext, OutlineNode } from '../api'
import { deadlineInfo, plural, sectionLabel } from '../format'
import { formatPages, reorderOutline } from '../sections'
import { citationLabel, citationNumbers, hasMissingSource } from './citationNumbers'

const context = (over: Partial<CitationContext> = {}): CitationContext => ({
  mode: 'CITATION',
  before: [],
  rest: [],
  ...over,
})

describe('citationNumbers', () => {
  it('ставить джерела цього розділу після згаданих раніше і перед рештою', () => {
    const numbers = citationNumbers(context({ before: ['a', 'b'], rest: ['c', 'd', 'e'] }), ['e', 'a', 'c'])
    expect([...numbers]).toEqual([
      ['a', 1],
      ['b', 2],
      ['e', 3],
      ['c', 4],
      ['d', 5],
    ])
  })

  it('в алфавітному режимі не зважає на порядок згадування в тексті', () => {
    const numbers = citationNumbers(context({ mode: 'ALPHABET', rest: ['a', 'b', 'c'] }), ['c', 'a'])
    expect(numbers.get('a')).toBe(1)
    expect(numbers.get('c')).toBe(3)
  })

  it('не дає номера видаленому джерелу', () => {
    const numbers = citationNumbers(context({ rest: ['a'] }), ['gone', 'a'])
    expect(numbers.has('gone')).toBe(false)
    expect(numbers.get('a')).toBe(1)
  })
})

describe('citationLabel', () => {
  const numbers = new Map([
    ['a', 4],
    ['b', 10],
    ['c', 8],
  ])

  it('оформлює посилання, як у вимогах до курсової', () => {
    expect(citationLabel(['a'], '', numbers)).toBe('[4]')
    expect(citationLabel(['b', 'a', 'c'], '', numbers)).toBe('[4,8,10]')
    expect(citationLabel(['a'], '35', numbers)).toBe('[4, с. 35]')
  })

  it('не додає сторінки до посилання на кілька джерел', () => {
    expect(citationLabel(['a', 'c'], '35', numbers)).toBe('[4,8]')
  })

  it('позначає видалене джерело знаком питання', () => {
    expect(citationLabel(['a', 'gone'], '', numbers)).toBe('[4,?]')
    expect(hasMissingSource(['a', 'gone'], numbers)).toBe(true)
    expect(hasMissingSource(['a'], numbers)).toBe(false)
  })
})

describe('форматування', () => {
  it('узгоджує слово з числом', () => {
    const days = (n: number) => `${n} ${plural(n, 'день', 'дні', 'днів')}`
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map(days)).toEqual([
      '1 день',
      '2 дні',
      '5 днів',
      '11 днів',
      '12 днів',
      '21 день',
      '22 дні',
      '25 днів',
      '111 днів',
    ])
  })

  it('рахує дні до терміну й виділяє останній тиждень', () => {
    const now = new Date(2026, 11, 1, 14)
    expect(deadlineInfo('2026-12-14T00:00:00.000Z', now)).toEqual({ label: '13 днів до терміну', tone: 'muted' })
    expect(deadlineInfo('2026-12-05T00:00:00.000Z', now)).toEqual({ label: '4 дні до терміну', tone: 'warning' })
    expect(deadlineInfo('2026-11-30T00:00:00.000Z', now)?.tone).toBe('danger')
    expect(deadlineInfo(null, now)).toBeNull()

    // Рахуються календарні дні за місцевим часом: одразу після півночі день уже змінився,
    // хоча за UTC у частині часових поясів ще триває попередній.
    const deadline = '2026-12-08T00:00:00.000Z'
    expect(deadlineInfo(deadline, new Date(2026, 11, 2, 23, 30))?.label).toBe('6 днів до терміну')
    expect(deadlineInfo(deadline, new Date(2026, 11, 3, 0, 30))?.label).toBe('5 днів до терміну')
    expect(deadlineInfo(deadline, new Date(2026, 11, 7, 12))?.label).toBe('1 день до терміну')
    expect(deadlineInfo(deadline, new Date(2026, 11, 8, 0, 30))?.label).toBe('термін сьогодні')
    expect(deadlineInfo(deadline, new Date(2026, 11, 8, 23, 30))?.label).toBe('термін сьогодні')
    expect(deadlineInfo(deadline, new Date(2026, 11, 9, 0, 30))?.label).toBe('термін минув')
  })

  it('складає назву розділу з номером', () => {
    expect(sectionLabel({ kind: 'CHAPTER', number: '2', title: 'Теоретичні відомості' })).toBe('Розділ 2. Теоретичні відомості')
    expect(sectionLabel({ kind: 'SUBSECTION', number: '2.1', title: 'Опис' })).toBe('2.1 Опис')
    expect(sectionLabel({ kind: 'APPENDIX', number: 'А', title: 'Інструкція' })).toBe('Додаток А. Інструкція')
    expect(sectionLabel({ kind: 'INTRO', number: null, title: 'Вступ' })).toBe('Вступ')
  })

  it('оцінює обсяг у сторінках', () => {
    expect(formatPages(0)).toBe('')
    expect(formatPages(1800)).toBe('≈ 1,0 стор.')
    expect(formatPages(4500)).toBe('≈ 2,5 стор.')
  })
})

describe('reorderOutline', () => {
  const node = (id: string, children: OutlineNode[] = []): OutlineNode => ({
    id,
    parentId: null,
    kind: 'CHAPTER',
    title: id,
    number: null,
    weight: 1,
    completed: false,
    progress: 0,
    charCount: 0,
    targetChars: 0,
    children,
  })

  it('переставляє сусідні розділи й не чіпає решту', () => {
    const outline = [node('intro'), node('a'), node('b'), node('c'), node('end')]
    expect(reorderOutline(outline, ['c', 'a', 'b']).map((item) => item.id)).toEqual(['intro', 'c', 'a', 'b', 'end'])
  })

  it('знаходить потрібний рівень у вкладеній структурі', () => {
    const outline = [node('a', [node('a1'), node('a2')]), node('b')]
    const result = reorderOutline(outline, ['a2', 'a1'])
    expect(result[0].children.map((item) => item.id)).toEqual(['a2', 'a1'])
    expect(result.map((item) => item.id)).toEqual(['a', 'b'])
  })
})
