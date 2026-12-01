import { describe, expect, it } from 'vitest'
import { captionLabel, captionNumbering } from './captions'
import { analyzeContent, isDocument } from './content'
import type { FlatSection } from './outline'

const text = (value: string, marks?: unknown[]) => ({ type: 'text', text: value, ...(marks ? { marks } : {}) })
const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content })
const caption = (kind: string, title = '') => ({
  type: 'caption',
  attrs: { kind },
  content: title ? [text(title)] : [],
})
const doc = (...content: unknown[]) => ({ type: 'doc', content })

describe('isDocument', () => {
  it('приймає лише обʼєкт із type: doc', () => {
    expect(isDocument(doc())).toBe(true)
    expect(isDocument({ type: 'paragraph' })).toBe(false)
    expect(isDocument('doc')).toBe(false)
    expect(isDocument(null)).toBe(false)
  })
})

describe('analyzeContent', () => {
  it('повертає нулі для порожнього або некоректного вмісту', () => {
    const empty = { charCount: 0, wordCount: 0, figureCount: 0, tableCount: 0, listingCount: 0, citedSources: [] }
    expect(analyzeContent(null)).toEqual(empty)
    expect(analyzeContent(doc())).toEqual(empty)
    expect(analyzeContent({ type: 'paragraph', content: [text('не документ')] })).toEqual(empty)
  })

  it('рахує знаки з пробілами та слова в межах абзацу', () => {
    const stats = analyzeContent(doc(paragraph(text('Мета роботи — веб застосунок'))))
    expect(stats.charCount).toBe(28)
    expect(stats.wordCount).toBe(5)
  })

  it('не розриває слово, поділене форматуванням на кілька фрагментів', () => {
    const stats = analyzeContent(doc(paragraph(text('Курс', [{ type: 'bold' }]), text('ова робота'))))
    expect(stats.wordCount).toBe(2)
  })

  it('не зливає останнє слово абзацу з першим словом наступного', () => {
    const stats = analyzeContent(doc(paragraph(text('перший')), paragraph(text('другий'))))
    expect(stats.wordCount).toBe(2)
    expect(stats.charCount).toBe(12)
  })

  it('рахує підписи за видами разом із вкладеними блоками', () => {
    const stats = analyzeContent(
      doc(
        caption('table', 'Порівняння аналогів'),
        { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [paragraph(text('Zotero'))] }] }] },
        { type: 'image', attrs: { src: '/x.png' } },
        caption('figure', 'Схема'),
        caption('figure'),
        caption('listing', 'Маршрут'),
        { type: 'codeBlock', content: [text('const a = 1')] },
      ),
    )
    expect(stats).toMatchObject({ figureCount: 2, tableCount: 1, listingCount: 1 })
  })
})

type Section = FlatSection & { figureCount: number; tableCount: number; listingCount: number }

const section = (over: Partial<Section> & { id: string }): Section => ({
  parentId: null,
  kind: 'CHAPTER',
  title: over.id,
  position: 0,
  weight: 0,
  completed: false,
  figureCount: 0,
  tableCount: 0,
  listingCount: 0,
  ...over,
})

describe('captionNumbering', () => {
  const sections = [
    section({ id: 'intro', kind: 'INTRO', position: 0, figureCount: 1 }),
    section({ id: 'ch1', position: 1, figureCount: 1 }),
    section({ id: 'ch1-1', parentId: 'ch1', kind: 'SUBSECTION', position: 0, figureCount: 2, tableCount: 1 }),
    section({ id: 'ch1-2', parentId: 'ch1', kind: 'SUBSECTION', position: 1, figureCount: 1 }),
    section({ id: 'ch2', position: 2 }),
    section({ id: 'ch2-1', parentId: 'ch2', kind: 'SUBSECTION', position: 0, listingCount: 3 }),
    section({ id: 'app', kind: 'APPENDIX', position: 3, figureCount: 4 }),
  ]

  it('продовжує нумерацію в межах розділу з урахуванням його власного тексту й попередніх підрозділів', () => {
    expect(captionNumbering(sections, 'ch1-2')).toEqual({
      prefix: '1',
      before: { figure: 3, table: 1, listing: 0 },
      elsewhere: { figure: 8, table: 1, listing: 3 },
    })
  })

  it('починає нумерацію заново в кожному розділі', () => {
    expect(captionNumbering(sections, 'ch2-1')?.before).toEqual({ figure: 0, table: 0, listing: 0 })
    expect(captionNumbering(sections, 'ch2-1')?.prefix).toBe('2')
  })

  it('використовує літеру додатка як префікс', () => {
    expect(captionNumbering(sections, 'app')?.prefix).toBe('А')
  })

  it('не дає префікса частинам без номера', () => {
    expect(captionNumbering(sections, 'intro')?.prefix).toBeNull()
  })

  it('повертає null для невідомого розділу', () => {
    expect(captionNumbering(sections, 'missing')).toBeNull()
  })
})

describe('captionLabel', () => {
  it('складає номер із номера розділу та порядкового номера', () => {
    expect(captionLabel('figure', '2', 1, 5)).toBe('Рис. 2.1')
    expect(captionLabel('table', '1', 3, 4)).toBe('Таблиця 1.3')
    expect(captionLabel('listing', 'А', 2, 2)).toBe('Лістинг А.2')
  })

  it('єдину таблицю чи лістинг у роботі позначає без номера розділу', () => {
    expect(captionLabel('table', '3', 1, 1)).toBe('Таблиця 1')
    expect(captionLabel('listing', '3', 1, 1)).toBe('Лістинг 1')
  })

  it('для рисунків правило єдиного елемента не діє', () => {
    expect(captionLabel('figure', '3', 1, 1)).toBe('Рис. 3.1')
  })

  it('поза розділами нумерує без префікса', () => {
    expect(captionLabel('figure', null, 2, 7)).toBe('Рис. 2')
  })
})
