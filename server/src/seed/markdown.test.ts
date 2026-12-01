import { describe, expect, it } from 'vitest'
import { analyzeContent, isDocument } from '../lib/content'
import { inline, markdownToDoc, type MarkdownContext } from './markdown'

const ctx: MarkdownContext = {
  source: (key) => `id-${key}`,
  image: (file) => `/api/projects/p/images/${file}`,
}

const convert = (markdown: string) => markdownToDoc(markdown, ctx).content!

describe('inline', () => {
  it('розбирає жирний, курсив і звичайний текст', () => {
    expect(inline('Це **важливо** і *тонко*.', ctx)).toEqual([
      { type: 'text', text: 'Це ' },
      { type: 'text', text: 'важливо', marks: [{ type: 'bold' }] },
      { type: 'text', text: ' і ' },
      { type: 'text', text: 'тонко', marks: [{ type: 'italic' }] },
      { type: 'text', text: '.' },
    ])
  })

  it('перетворює посилання на джерела й ставить перед ними нерозривний пробіл', () => {
    expect(inline('Описано в [@lecun2015].', ctx)).toEqual([
      { type: 'text', text: 'Описано в\u00a0' },
      { type: 'citation', attrs: { sourceIds: ['id-lecun2015'], pages: '' } },
      { type: 'text', text: '.' },
    ])
    expect(inline('[@a; @b]', ctx)).toEqual([{ type: 'citation', attrs: { sourceIds: ['id-a', 'id-b'], pages: '' } }])
    expect(inline('[@martin2019, с. 35–40]', ctx)).toEqual([
      { type: 'citation', attrs: { sourceIds: ['id-martin2019'], pages: '35–40' } },
    ])
  })

  it('не створює порожніх фрагментів тексту', () => {
    expect(inline('', ctx)).toEqual([])
    expect(inline('**лише жирний**', ctx)).toHaveLength(1)
  })
})

describe('markdownToDoc', () => {
  it('зливає рядки одного абзацу й розділяє абзаци порожнім рядком', () => {
    expect(convert('Перший рядок\nпродовження.\n\nДругий абзац.')).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'Перший рядок продовження.' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Другий абзац.' }] },
    ])
  })

  it('розбирає марковані й нумеровані списки', () => {
    const [bullets, ordered] = convert('- один\n- два\n\n1. перший\n2. другий')
    expect(bullets.type).toBe('bulletList')
    expect(bullets.content).toHaveLength(2)
    expect(bullets.content![1]).toEqual({
      type: 'listItem',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'два' }] }],
    })
    expect(ordered.type).toBe('orderedList')
    expect(ordered.content).toHaveLength(2)
  })

  it('ставить підпис над таблицею й позначає рядок заголовків', () => {
    const [caption, table] = convert('Таблиця: Порівняння\n| Засіб | Оцінка |\n|---|---|\n| React | 5 |')
    expect(caption).toEqual({ type: 'caption', attrs: { kind: 'table' }, content: [{ type: 'text', text: 'Порівняння' }] })
    expect(table.content!.map((row) => row.content!.map((cell) => cell.type))).toEqual([
      ['tableHeader', 'tableHeader'],
      ['tableCell', 'tableCell'],
    ])
    expect(table.content![1].content![0].content).toEqual([{ type: 'paragraph', content: [{ type: 'text', text: 'React' }] }])
  })

  it('ставить підпис під рисунком', () => {
    expect(convert('![Архітектура застосунку](architecture.png)')).toEqual([
      { type: 'image', attrs: { src: '/api/projects/p/images/architecture.png' } },
      { type: 'caption', attrs: { kind: 'figure' }, content: [{ type: 'text', text: 'Архітектура застосунку' }] },
    ])
  })

  it('зберігає код лістингу без змін разом із відступами', () => {
    const [caption, code, after] = convert('Лістинг: Запуск\n```bash\nnpm install\n  npm run dev\n```\nТекст після коду.')
    expect(caption.attrs).toEqual({ kind: 'listing' })
    expect(code).toEqual({ type: 'codeBlock', content: [{ type: 'text', text: 'npm install\n  npm run dev' }] })
    expect(after.type).toBe('paragraph')
  })

  it('дає документ, який приймає сервер і з якого рахуються показники', () => {
    const doc = markdownToDoc(
      'Вступний абзац [@a].\n\n![Схема](s.png)\n\nТаблиця: Дані\n| а | б |\n|---|---|\n| 1 | 2 |\n\nЛістинг: Код\n```\nx = 1\n```\n\nКінець.',
      ctx,
    )
    expect(isDocument(doc)).toBe(true)
    expect(analyzeContent(doc)).toMatchObject({
      figureCount: 1,
      tableCount: 1,
      listingCount: 1,
      citedSources: ['id-a'],
    })
  })

  it('не губить блок, якщо перед ним немає порожнього рядка', () => {
    expect(convert('Текст перед списком:\n- пункт').map((node) => node.type)).toEqual(['paragraph', 'bulletList'])
    expect(convert('Текст.\nТаблиця: Назва\n| а |\n').map((node) => node.type)).toEqual(['paragraph', 'caption', 'table'])
  })
})
