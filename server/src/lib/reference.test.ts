import { describe, expect, it } from 'vitest'
import { citationContext, citedInOrder, numberSources } from './citations'
import { looksLikeDoi, normalizeCrossrefItem } from './crossref'
import { findDuplicate, normalizeTitle, titleSimilarity } from './duplicates'
import type { FlatSection } from './outline'
import { formatReference, normalizeDoi, orderSources, type ReferenceSource } from './reference'

const source = (over: Partial<ReferenceSource>): ReferenceSource => ({
  type: 'OTHER',
  title: 'Назва',
  authors: [],
  year: null,
  container: '',
  volume: '',
  issue: '',
  pages: '',
  city: '',
  publisher: '',
  doi: null,
  url: null,
  accessedAt: null,
  ...over,
})

describe('formatReference', () => {
  it('описує книгу: автор, назва, місто, видавництво, рік, обсяг', () => {
    const reference = formatReference(
      source({
        type: 'BOOK',
        authors: ['Бичківський О. О.'],
        title: 'Міжнародне приватне право : конспект лекцій',
        city: 'Запоріжжя',
        publisher: 'ЗНУ',
        year: 2015,
        pages: '82',
      }),
    )
    expect(reference).toBe('Бичківський О. О. Міжнародне приватне право : конспект лекцій. Запоріжжя : ЗНУ, 2015. 82 с.')
  })

  it('описує статтю українською: журнал, рік, номер, сторінки', () => {
    const reference = formatReference(
      source({
        type: 'ARTICLE',
        authors: ['Кулініч О. О.'],
        title: 'Право на освіту в системі конституційних прав людини і громадянина та його гарантії',
        container: 'Часопис Київського університету права',
        year: 2007,
        issue: '4',
        pages: '88-92',
      }),
    )
    expect(reference).toBe(
      'Кулініч О. О. Право на освіту в системі конституційних прав людини і громадянина та його гарантії. Часопис Київського університету права. 2007. № 4. С. 88–92.',
    )
  })

  it('для англомовної статті бере англійські скорочення й додає DOI', () => {
    const reference = formatReference(
      source({
        type: 'ARTICLE',
        authors: ['Bletskan D. I.', 'Glukhov K. E.', 'Frolova V. V.'],
        title: 'Electronic structure of 2H-SnSe2: ab initio modeling and comparison with experiment',
        container: 'Semiconductor Physics Quantum Electronics & Optoelectronics',
        year: 2016,
        volume: '19',
        issue: '1',
        pages: '98–108',
        doi: 'https://doi.org/10.15407/SPQEO19.01.098',
      }),
    )
    expect(reference).toBe(
      'Bletskan D. I., Glukhov K. E., Frolova V. V. Electronic structure of 2H-SnSe2: ab initio modeling and comparison with experiment. Semiconductor Physics Quantum Electronics & Optoelectronics. 2016. Vol. 19, No 1. P. 98–108. DOI: https://doi.org/10.15407/spqeo19.01.098.',
    )
  })

  it('описує електронний ресурс з адресою та датою звернення', () => {
    const reference = formatReference(
      source({
        type: 'WEBSITE',
        title: 'Влада очима історії : фотовиставка',
        url: 'http://www.kmu.gov.ua/control/uk/photogallery/gallery?galleryId=15725757&',
        accessedAt: new Date('2017-11-15T00:00:00Z'),
      }),
    )
    expect(reference).toBe(
      'Влада очима історії : фотовиставка. URL: http://www.kmu.gov.ua/control/uk/photogallery/gallery?galleryId=15725757& (дата звернення: 15.11.2017).',
    )
  })

  it('наводить перших трьох авторів, якщо їх більше', () => {
    const reference = formatReference(
      source({ type: 'BOOK', authors: ['Перший А. А.', 'Другий Б. Б.', 'Третій В. В.', 'Четвертий Г. Г.'], year: 2020 }),
    )
    expect(reference).toBe('Перший А. А., Другий Б. Б., Третій В. В. та ін. Назва. 2020.')
  })

  it('не подвоює крапку після назви та назви сайту', () => {
    const reference = formatReference(
      source({ type: 'WEBSITE', title: 'Tiptap Docs.', container: 'Tiptap.', url: 'https://tiptap.dev/docs' }),
    )
    expect(reference).toBe('Tiptap Docs. Tiptap. URL: https://tiptap.dev/docs.')
  })
})

describe('normalizeDoi і looksLikeDoi', () => {
  it('зводить різні записи DOI до одного вигляду', () => {
    expect(normalizeDoi('https://doi.org/10.1000/XYZ')).toBe('10.1000/xyz')
    expect(normalizeDoi('doi: 10.1000/xyz')).toBe('10.1000/xyz')
    expect(normalizeDoi(' 10.1000/xyz ')).toBe('10.1000/xyz')
  })

  it('відрізняє DOI від звичайного пошукового запиту', () => {
    expect(looksLikeDoi('10.1145/3377811.3380330')).toBe(true)
    expect(looksLikeDoi('https://doi.org/10.1145/3377811.3380330')).toBe(true)
    expect(looksLikeDoi('clean code')).toBe(false)
    expect(looksLikeDoi('10.5 відсотків')).toBe(false)
  })
})

describe('orderSources і нумерація посилань', () => {
  const day = (n: number) => new Date(Date.UTC(2026, 11, n))
  const sources = [
    { id: 'tiptap', title: 'Tiptap Docs', authors: [], createdAt: day(1) },
    { id: 'martin', title: 'Чистий код', authors: ['Мартін Р.'], createdAt: day(2) },
    { id: 'fowler', title: 'Refactoring', authors: ['Fowler M.'], createdAt: day(3) },
    { id: 'bondar', title: 'Алгоритми', authors: ['Бондар І. П.'], createdAt: day(4) },
  ]
  const section = (id: string, position: number, citedSources: string[], parentId: string | null = null) =>
    ({ id, parentId, kind: parentId ? 'SUBSECTION' : 'CHAPTER', title: id, position, weight: 1, completed: false, citedSources }) satisfies FlatSection & {
      citedSources: string[]
    }
  const sections = [
    section('ch2', 1, ['bondar']),
    section('ch1', 0, []),
    section('ch1-1', 0, ['fowler', 'martin'], 'ch1'),
    section('ch1-2', 1, ['martin', 'gone'], 'ch1'),
  ]

  it('у режимі CITATION нумерує за першим згадуванням, а джерела без посилань ставить у кінець', () => {
    expect(citedInOrder(sections)).toEqual(['fowler', 'martin', 'gone', 'bondar'])
    expect(numberSources(sources, sections, 'CITATION').map((item) => item.id)).toEqual([
      'fowler',
      'martin',
      'bondar',
      'tiptap',
    ])
  })

  it('у режимі ALPHABET ставить кирилицю перед латиницею', () => {
    expect(orderSources(sources, [], 'ALPHABET').map((item) => item.id)).toEqual(['bondar', 'martin', 'fowler', 'tiptap'])
  })

  it('дає редактору джерела, згадані раніше, і решту в порядку подальших згадувань', () => {
    expect(citationContext(sections, sources, 'ch1-2', 'CITATION')).toEqual({
      mode: 'CITATION',
      before: ['fowler', 'martin'],
      rest: ['bondar', 'tiptap'],
    })
    expect(citationContext(sections, sources, 'ch1-1', 'CITATION')).toEqual({
      mode: 'CITATION',
      before: [],
      rest: ['martin', 'bondar', 'tiptap', 'fowler'],
    })
  })

  it('в алфавітному режимі номери не залежать від тексту розділу', () => {
    expect(citationContext(sections, sources, 'ch1-2', 'ALPHABET')).toEqual({
      mode: 'ALPHABET',
      before: [],
      rest: ['bondar', 'martin', 'fowler', 'tiptap'],
    })
  })
})

describe('пошук дублікатів', () => {
  const library = [
    { id: 'a', title: 'Clean Code: A Handbook of Agile Software Craftsmanship', doi: null, year: 2008 },
    { id: 'b', title: 'Deep learning', doi: '10.1038/nature14539', year: 2015 },
  ]

  it('нормалізує назву: регістр, розділові знаки, пробіли', () => {
    expect(normalizeTitle('  Clean Code:  A Handbook! ')).toBe('clean code a handbook')
  })

  it('оцінює схожість назв за спільними словами', () => {
    expect(titleSimilarity('Deep learning', 'deep  Learning.')).toBe(1)
    expect(titleSimilarity('Deep learning', 'Machine learning')).toBeCloseTo(1 / 3)
  })

  it('знаходить джерело за DOI, записаним інакше', () => {
    expect(findDuplicate({ title: 'Інша назва', doi: 'https://doi.org/10.1038/NATURE14539' }, library)?.id).toBe('b')
  })

  it('знаходить джерело за назвою з іншими розділовими знаками', () => {
    expect(findDuplicate({ title: 'clean code — a handbook of agile software craftsmanship' }, library)?.id).toBe('a')
  })

  it('не вважає дублікатом схожу назву іншого року та іншу публікацію', () => {
    expect(findDuplicate({ title: 'Deep learning', year: 2021, doi: '10.1000/other' }, library)).toBeNull()
    expect(findDuplicate({ title: 'Deep learning for computer vision', year: 2015 }, library)).toBeNull()
  })
})

describe('normalizeCrossrefItem', () => {
  it('перетворює запис Crossref на джерело з авторами у вигляді «Прізвище І. Б.»', () => {
    const found = normalizeCrossrefItem({
      DOI: '10.1038/NATURE14539',
      URL: 'https://doi.org/10.1038/nature14539',
      type: 'journal-article',
      title: ['Deep <i>learning</i>'],
      author: [
        { given: 'Yann', family: 'LeCun' },
        { given: 'Jean-Paul Marie', family: 'Durand' },
        { name: 'Research Group' },
      ],
      issued: { 'date-parts': [[2015, 5, 27]] },
      'container-title': ['Nature'],
      volume: '521',
      issue: '7553',
      page: '436-444',
      publisher: 'Springer Science and Business Media LLC',
    })
    expect(found).toEqual({
      type: 'ARTICLE',
      title: 'Deep learning',
      authors: ['LeCun Y.', 'Durand J.-P. M.', 'Research Group'],
      year: 2015,
      container: 'Nature',
      volume: '521',
      issue: '7553',
      pages: '436-444',
      city: '',
      publisher: 'Springer Science and Business Media LLC',
      doi: '10.1038/nature14539',
      url: 'https://doi.org/10.1038/nature14539',
    })
  })

  it('відкидає запис без назви й позначає невідомий тип як OTHER', () => {
    expect(normalizeCrossrefItem({ DOI: '10.1/x' })).toBeNull()
    expect(normalizeCrossrefItem({ title: ['Dataset'], type: 'dataset' })?.type).toBe('OTHER')
  })

  it('розкодовує сутності HTML у назвах і не чіпає невідомі', () => {
    const found = normalizeCrossrefItem({
      title: ['Testing &amp; debugging: a &lt; b &#8211; &#x41;&nbsp;case &unknown; &amp;lt;'],
      'container-title': ['Science &amp; Engineering'],
      publisher: 'O&apos;Reilly',
    })
    expect(found?.title).toBe('Testing & debugging: a < b – A case &unknown; &lt;')
    expect(found?.container).toBe('Science & Engineering')
    expect(found?.publisher).toBe("O'Reilly")
  })
})
