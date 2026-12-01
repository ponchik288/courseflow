import { describe, expect, it } from 'vitest'
import { findAbbreviations, reviewProject, type ReviewInput, type ReviewSection, type ReviewSource } from './review'

const text = (value: string) => ({ type: 'text', text: value })
const p = (...content: unknown[]) => ({
  type: 'paragraph',
  content: content.map((item) => (typeof item === 'string' ? text(item) : item)),
})
const caption = (kind: string, title = 'Назва') => ({ type: 'caption', attrs: { kind }, content: title ? [text(title)] : [] })
const cite = (sourceIds: string[], pages = '') => ({ type: 'citation', attrs: { sourceIds, pages } })
const doc = (...content: unknown[]) => ({ type: 'doc', content })
const image = { type: 'image', attrs: { src: '/api/projects/p/images/i' } }
const table = { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('1')] }] }] }
const code = (value = 'npm test') => ({ type: 'codeBlock', content: [text(value)] })

const length = (node: unknown): number => {
  const item = node as { text?: string; content?: unknown[] }
  return (item.text?.length ?? 0) + (item.content ?? []).reduce((sum: number, child) => sum + length(child), 0)
}

function section(over: Partial<ReviewSection> & { id: string }): ReviewSection {
  const content = over.content ?? null
  const captions = { figure: 0, table: 0, listing: 0 }
  const cited: string[] = []
  const visit = (node: { type?: string; attrs?: { kind?: string; sourceIds?: string[] }; content?: unknown[] }) => {
    if (node.type === 'caption') captions[node.attrs!.kind as keyof typeof captions] += 1
    if (node.type === 'citation') cited.push(...(node.attrs?.sourceIds ?? []))
    node.content?.forEach((child) => visit(child as never))
  }
  if (content) visit(content as never)
  return {
    parentId: null,
    kind: 'CHAPTER',
    title: over.id,
    position: 0,
    weight: 5,
    completed: true,
    charCount: content ? length(content) : 0,
    figureCount: captions.figure,
    tableCount: captions.table,
    listingCount: captions.listing,
    citedSources: [...new Set(cited)],
    ...over,
    content,
  }
}

const source = (over: Partial<ReviewSource> & { id: string }): ReviewSource => ({
  type: 'ARTICLE',
  title: `Джерело ${over.id}`,
  authors: ['Автор А. А.'],
  year: 2020,
  container: 'Журнал',
  publisher: '',
  url: null,
  accessedAt: null,
  ...over,
})

const filled = 'Достатньо довгий текст частини роботи. '.repeat(40)

/** Робота, до якої в перевірки немає зауважень: на її тлі видно, що саме ловить кожне правило. */
function clean(): ReviewInput {
  return {
    project: {
      university: 'ЛНУ імені Івана Франка',
      faculty: 'Електроніки',
      department: 'Системного проєктування',
      student: 'Шевченко Т. Г.',
      studentGroup: 'ФЕІ-35',
      supervisor: 'Франко І. Я.',
      // Тексту в прикладі близько 3,5 сторінки: цього досить для цілі в 4 сторінки.
      targetPages: 4,
    },
    sections: [
      section({ id: 'title', kind: 'TITLE_PAGE', title: 'Титульна сторінка', position: 0 }),
      section({ id: 'abstract-en', kind: 'ABSTRACT_EN', title: 'Abstract', position: 1, content: doc(p('This paper describes a web application.')) }),
      section({ id: 'glossary', kind: 'GLOSSARY', title: 'Перелік умовних позначень', position: 2, content: doc(p('API – прикладний програмний інтерфейс.')) }),
      section({ id: 'contents', kind: 'CONTENTS', title: 'Зміст', position: 3, completed: false }),
      section({ id: 'ch1', title: 'Постановка завдання', position: 4, content: doc(p(filled, cite(['a']))) }),
      section({ id: 'ch2', title: 'Теоретичні відомості', position: 5, content: doc(p(filled)) }),
      section({ id: 'ch3', title: 'Реалізація', position: 6, content: doc(p(`${filled} Сервер надає API.`)) }),
      section({ id: 'ch4', title: 'Тестування', position: 7, content: doc(p(filled)) }),
      section({ id: 'repo', kind: 'REPO_LINK', title: 'Покликання на код', position: 8, content: doc(p('Код: https://github.com/user/courseflow')) }),
      section({ id: 'sources', kind: 'SOURCES', title: 'Список використаних джерел', position: 9 }),
    ],
    sources: [source({ id: 'a' })],
  }
}

const codes = (input: ReviewInput) => reviewProject(input).map((finding) => finding.code)
const find = (input: ReviewInput, code: string) => reviewProject(input).find((finding) => finding.code === code)

/** Замінює текст однієї частини та перераховує її показники: обсяг, підписи, згадані джерела. */
function withContent(input: ReviewInput, id: string, content: unknown, over: Partial<ReviewSection> = {}): ReviewInput {
  input.sections = input.sections.map((item) => {
    if (item.id !== id) return item
    const { id: sectionId, parentId, kind, title, position, weight, completed } = item
    return section({ id: sectionId, parentId, kind, title, position, weight, completed, ...over, content })
  })
  return input
}

describe('reviewProject', () => {
  it('не має зауважень до повністю оформленої роботи', () => {
    expect(reviewProject(clean())).toEqual([])
  })

  it('сортує зауваження: помилки, попередження, примітки', () => {
    const input = clean()
    input.project.student = ''
    input.sections[4].completed = false
    input.sections[5].title = 'Теоретичні відомості.'
    expect(reviewProject(input).map((finding) => finding.severity)).toEqual(['error', 'warning', 'note'])
  })

  describe('структура', () => {
    it('перелічує незаповнені дані титульної сторінки', () => {
      const input = clean()
      input.project.department = ' '
      input.project.studentGroup = ''
      const finding = find(input, 'title-page')!
      expect(finding.severity).toBe('error')
      expect(finding.text).toBe('Бракує: кафедра, група.')
      expect(finding.link).toBe('export')
    })

    it('знаходить порожні частини, але не вимагає тексту від титульної сторінки, змісту і списку джерел', () => {
      const input = withContent(clean(), 'ch2', null)
      const empty = reviewProject(input).filter((finding) => finding.code === 'empty-part')
      expect(empty.map((finding) => finding.title)).toEqual(['Порожня частина: Розділ 2. Теоретичні відомості'])
      expect(empty[0].link).toBe('editor/ch2')
    })

    it('перевіряє порожнечу в підрозділах, а не в розділі, що їх містить', () => {
      const input = withContent(clean(), 'ch2', null)
      input.sections.push(section({ id: 'ch2-1', parentId: 'ch2', kind: 'SUBSECTION', title: 'Огляд', content: doc(p(filled)) }))
      expect(codes(input)).not.toContain('empty-part')
    })

    it('попереджає, якщо розділів основної частини менше чотирьох', () => {
      const input = clean()
      input.sections = input.sections.filter((item) => item.id !== 'ch4')
      expect(find(input, 'chapters-missing')?.title).toBe('Розділів основної частини: 3 із чотирьох')
    })

    it('вимагає адресу репозиторію на GitHub', () => {
      const input = withContent(clean(), 'repo', doc(p('Код лежить у мене на диску.')))
      expect(find(input, 'repo-link')?.severity).toBe('error')
    })

    it('помічає кириличний текст в англійській анотації', () => {
      const input = withContent(clean(), 'abstract-en', doc(p('У роботі описано вебзастосунок.')), { kind: 'ABSTRACT_EN' })
      expect(find(input, 'abstract-language')?.link).toBe('editor/abstract-en')
    })

    it('помічає крапку в кінці заголовка', () => {
      const input = clean()
      input.sections[6].title = 'Реалізація. '
      expect(find(input, 'title-period')?.title).toBe('Заголовок закінчується крапкою: Розділ 3. Реалізація. ')
    })

    it('рахує частини без позначки «завершено», крім змісту', () => {
      const input = clean()
      input.sections[4].completed = false
      input.sections[7].completed = false
      expect(find(input, 'not-completed')?.title).toBe('Не позначено завершеними: 2 частини')
    })

    it('зауважує малий обсяг тексту', () => {
      const input = clean()
      input.project.targetPages = 30
      expect(find(input, 'volume')?.title).toMatch(/^Обсяг тексту ≈ 3,\d стор\. із 30$/)
    })
  })

  describe('рисунки, таблиці й лістинги', () => {
    it('не має зауважень до правильно оформлених обʼєктів', () => {
      const input = withContent(
        clean(),
        'ch2',
        doc(
          p(`${filled} Схему показано на рис. 2.1, дані — в таблиці 1, а код — у лістингу 1.`),
          image,
          caption('figure'),
          caption('table'),
          table,
          caption('listing'),
          code(),
          p('Пояснення до коду.'),
        ),
      )
      expect(reviewProject(input)).toEqual([])
    })

    it('вимагає назву в підписі', () => {
      const input = withContent(clean(), 'ch2', doc(p(`${filled} Див. рис. 2.1.`), image, caption('figure', '')))
      const finding = find(input, 'caption-empty')!
      expect(finding.severity).toBe('error')
      expect(finding.title).toBe('Підпис без назви: Рис. 2.1')
    })

    it('вимагає згадку про обʼєкт у тексті перед ним', () => {
      const input = withContent(clean(), 'ch2', doc(p(filled), image, caption('figure'), p('Як показано на рис. 2.1, усе працює.')))
      expect(find(input, 'not-mentioned')?.title).toBe('Немає згадки в тексті перед обʼєктом: Рис. 2.1')
    })

    it('не плутає рисунок 2.1 з рисунком 2.10', () => {
      const input = withContent(clean(), 'ch2', doc(p(`${filled} Див. рис. 2.10.`), image, caption('figure')))
      expect(codes(input)).toContain('not-mentioned')
    })

    it('нумерує обʼєкти підрозділів у межах розділу', () => {
      const input = clean()
      input.sections.push(
        section({ id: 'ch2-1', parentId: 'ch2', kind: 'SUBSECTION', title: 'Перший', position: 0, content: doc(p(`${filled} Див. рис. 2.1.`), image, caption('figure')) }),
        section({ id: 'ch2-2', parentId: 'ch2', kind: 'SUBSECTION', title: 'Другий', position: 1, content: doc(p(`${filled} Див. рис. 2.1.`), image, caption('figure')) }),
      )
      const finding = find(input, 'not-mentioned')!
      // Рисунок другого підрозділу має номер 2.2, а в тексті перед ним згадано лише 2.1.
      expect(finding.title).toBe('Немає згадки в тексті перед обʼєктом: Рис. 2.2')
      expect(finding.link).toBe('editor/ch2-2')
    })

    it('знаходить обʼєкти без підписів і підписи без обʼєктів', () => {
      const input = withContent(clean(), 'ch2', doc(p(`${filled} Див. табл. 1.`), image, table, code(), p('Текст.'), caption('table'), p('Кінець.')))
      const titles = reviewProject(input).map((finding) => finding.title)
      expect(titles).toEqual(
        expect.arrayContaining(['Рисунок без підпису', 'Таблиця без підпису', 'Лістинг без підпису', 'Підпис без обʼєкта: Таблиця 1']),
      )
    })

    it('не радить закінчувати частину лістингом', () => {
      const input = withContent(clean(), 'ch2', doc(p(`${filled} Див. лістинг 1.`), caption('listing'), code()))
      expect(find(input, 'ends-with-listing')?.title).toBe('Частина закінчується лістингом: Розділ 2. Теоретичні відомості')
    })
  })

  describe('джерела', () => {
    it('вимагає хоча б одне джерело', () => {
      const input = withContent(clean(), 'ch1', doc(p(filled)))
      input.sources = []
      expect(find(input, 'sources-missing')?.severity).toBe('error')
    })

    it('знаходить посилання на видалені джерела', () => {
      const input = withContent(clean(), 'ch1', doc(p(filled, cite(['a', 'gone']), cite([]))))
      const finding = find(input, 'citation-broken')!
      expect(finding.severity).toBe('error')
      expect(finding.text).toContain('2 посилання')
    })

    it('перелічує джерела без посилань у тексті', () => {
      const input = clean()
      input.sources.push(source({ id: 'b', title: 'Зайва книга' }), source({ id: 'c', title: 'Ще одна' }))
      const finding = find(input, 'source-uncited')!
      expect(finding.title).toBe('Джерела без посилань у тексті: 2')
      expect(finding.text).toContain('«Зайва книга», «Ще одна»')
    })

    it('радить указувати сторінки в посиланнях на книги', () => {
      const input = withContent(clean(), 'ch1', doc(p(filled, cite(['a']), cite(['book']))))
      input.sources.push(source({ id: 'book', type: 'BOOK', publisher: 'Фабула' }))
      expect(find(input, 'book-pages')?.severity).toBe('note')

      const withPages = withContent(clean(), 'ch1', doc(p(filled, cite(['a']), cite(['book'], '35'))))
      withPages.sources.push(source({ id: 'book', type: 'BOOK', publisher: 'Фабула' }))
      expect(codes(withPages)).not.toContain('book-pages')
    })

    it('називає поля, яких бракує для бібліографічного опису', () => {
      const input = withContent(clean(), 'ch1', doc(p(filled, cite(['a', 'site', 'book']))))
      input.sources.push(
        source({ id: 'site', type: 'WEBSITE', title: 'Документація', authors: [], year: null, container: '' }),
        source({ id: 'book', type: 'BOOK', title: 'Книга', authors: [], year: null }),
      )
      const texts = reviewProject(input)
        .filter((finding) => finding.code === 'source-incomplete')
        .map((finding) => finding.text)
      expect(texts).toEqual([
        'Для бібліографічного опису бракує: адреса, дата звернення.',
        'Для бібліографічного опису бракує: автори, рік, видавництво.',
      ])
    })

    it('не вимагає авторів від стандартів і методичних матеріалів', () => {
      const input = withContent(clean(), 'ch1', doc(p(filled, cite(['a', 'standard']))))
      input.sources.push(source({ id: 'standard', type: 'OTHER', title: 'ДСТУ 8302:2015', authors: [], year: 2016 }))
      expect(codes(input)).not.toContain('source-incomplete')
    })
  })

  describe('скорочення', () => {
    it('не вважає скороченнями назви файлів', () => {
      expect(findAbbreviations('Опис лежить у файлах README.md і docs/FILES.md, а схема – у форматі SVG.')).toEqual(['SVG'])
    })

    it('знаходить скорочення великими літерами й пропускає римські числа та звичайні слова', () => {
      expect(findAbbreviations('Сервер REST API на HTTP/2 зберігає дані в СУБД; XXI століття, розділ II, A4, Слово.')).toEqual([
        'REST',
        'API',
        'HTTP',
        'СУБД',
      ])
    })

    it('називає скорочення, яких немає в переліку, за частотою вживання', () => {
      const input = withContent(clean(), 'ch3', doc(p(`${filled} Клієнт і сервер обмінюються JSON через API. Токен JWT лежить у cookie. JSON зручний.`)))
      const finding = find(input, 'abbreviations')!
      expect(finding.terms).toEqual(['JSON', 'JWT'])
      expect(finding.title).toBe('У переліку скорочень немає: 2 скорочення')
      expect(finding.link).toBe('editor/glossary')
    })

    it('не шукає скорочень у лістингах та англійській анотації', () => {
      const input = withContent(clean(), 'ch3', doc(p(`${filled} Див. лістинг 1.`), caption('listing'), code('SELECT * FROM users WHERE id = 1'), p('Пояснення.')))
      withContent(input, 'abstract-en', doc(p('The REST API uses JSON.')), { kind: 'ABSTRACT_EN' })
      expect(codes(input)).not.toContain('abbreviations')
    })
  })
})
