import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import {
  breakableUrls,
  headingText,
  renderDocx,
  withUnitWord,
  type ExportInput,
  type ExportSection,
} from './document'
import { fitInto, imageSize } from './imageSize'
import { mm, PROFILE, TEXT_WIDTH } from './profile'

const text = (value: string, ...marks: string[]) => ({ type: 'text', text: value, marks: marks.map((type) => ({ type })) })
const p = (...content: unknown[]) => ({
  type: 'paragraph',
  content: content.map((item) => (typeof item === 'string' ? text(item) : item)),
})
const caption = (kind: string, title: string) => ({ type: 'caption', attrs: { kind }, content: [text(title)] })
const doc = (...content: unknown[]) => ({ type: 'doc', content })

/** Заголовок файлу PNG із заданими розмірами: для читання розмірів решта файлу не потрібна. */
function pngHeader(width: number, height: number): Uint8Array {
  const data = new Uint8Array(33)
  data.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  const view = new DataView(data.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return data
}

function section(over: Partial<ExportSection> & { id: string }): ExportSection {
  return {
    parentId: null,
    kind: 'CHAPTER',
    title: over.id,
    position: 0,
    weight: 1,
    completed: false,
    content: null,
    figureCount: 0,
    tableCount: 0,
    listingCount: 0,
    ...over,
  }
}

const input = (): ExportInput => ({
  project: {
    topic: 'Розробка програми для підтримки написання курсової.',
    type: 'COURSEWORK',
    ministry: 'Міністерство освіти і науки України',
    university: 'Львівський національний університет імені Івана Франка',
    faculty: 'Електроніки та компʼютерних технологій',
    department: 'Кафедра системного проєктування',
    specialty: '',
    student: 'Шевченко Тарас Григорович',
    studentGroup: 'ФЕІ-35',
    studentFemale: false,
    supervisor: 'Франко І. Я.',
    supervisorTitle: 'доц.',
    city: 'Львів',
    year: 2026,
  },
  sections: [
    section({ id: 'title', kind: 'TITLE_PAGE', title: 'Титульна сторінка', position: 0 }),
    section({ id: 'contents', kind: 'CONTENTS', title: 'Зміст', position: 1 }),
    section({
      id: 'intro',
      kind: 'INTRO',
      title: 'Вступ',
      position: 2,
      content: doc(p('Якість коду важлива ', { type: 'citation', attrs: { sourceIds: ['book'], pages: '35' } }, '.')),
    }),
    section({ id: 'ch1', title: 'Постановка завдання.', position: 3 }),
    section({
      id: 'ch1-1',
      parentId: 'ch1',
      kind: 'SUBSECTION',
      title: 'Вхідні дані',
      tableCount: 1,
      content: doc(
        p('Дані подано в табл. 1.1 ', { type: 'citation', attrs: { sourceIds: ['article', 'book', 'gone'], pages: '' } }),
        caption('table', 'Вхідні дані'),
        {
          type: 'table',
          content: [
            { type: 'tableRow', content: [{ type: 'tableHeader', content: [p('Показник')] }, { type: 'tableHeader', content: [p('Значення')] }] },
            { type: 'tableRow', content: [{ type: 'tableCell', content: [p('Шрифт')] }, { type: 'tableCell', content: [p('14 пт')] }] },
          ],
        },
      ),
    }),
    section({ id: 'ch2', title: 'Реалізація', position: 4 }),
    section({
      id: 'ch2-1',
      parentId: 'ch2',
      kind: 'SUBSECTION',
      title: 'Архітектура',
      figureCount: 1,
      listingCount: 1,
      content: doc(
        { type: 'image', attrs: { src: '/api/projects/p/images/img' } },
        caption('figure', 'Схема застосунку'),
        caption('listing', 'Запуск'),
        { type: 'codeBlock', content: [text('npm install\n\tnpm run dev')] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [p('перший пункт')] }] },
      ),
    }),
    section({ id: 'sources', kind: 'SOURCES', title: 'Список використаних джерел', position: 5 }),
    section({ id: 'app', kind: 'APPENDIX', title: 'Інструкція', position: 6 }),
  ],
  sources: [
    { id: 'article', reference: 'LeCun Y. Deep learning. Nature. 2015.' },
    { id: 'book', reference: 'Мартін Р. Чистий код. Харків : Фабула, 2019. 416 с.' },
  ],
  images: new Map([['img', { mime: 'image/png', data: pngHeader(1280, 640) }]]),
})

async function unpack(data: ExportInput) {
  const zip = await JSZip.loadAsync(await renderDocx(data))
  const read = (name: string) => zip.file(name)!.async('string')
  const body = await read('word/document.xml')
  // Текст документа без розмітки: фрагменти одного абзацу зливаються, абзаци розділяє перенос рядка.
  const plain = body
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
  return { zip, body, plain, styles: await read('word/styles.xml') }
}

describe('профіль оформлення', () => {
  it('переводить міліметри у твіпи', () => {
    expect(mm(25.4)).toBe(1440)
    expect(PROFILE.margin).toEqual({ top: 1134, bottom: 1134, left: 1701, right: 567 })
    expect(PROFILE.indent).toBe(709)
    expect(TEXT_WIDTH).toBe(mm(210) - 1701 - 567)
  })
})

describe('imageSize', () => {
  it('читає розміри PNG і JPEG із заголовка файлу', () => {
    expect(imageSize(pngHeader(900, 420))).toEqual({ width: 900, height: 420 })
    // JPEG: початок файлу, сегмент APP0 на 4 байти даних і сегмент SOF0 з розмірами 300 × 200.
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 200, 1, 44, 3, 0, 0, 0])
    expect(imageSize(jpeg)).toEqual({ width: 300, height: 200 })
    expect(imageSize(new Uint8Array([1, 2, 3, 4]))).toBeNull()
  })

  it('зменшує рисунок до ширини тексту й ніколи не збільшує', () => {
    expect(fitInto({ width: 1284, height: 600 }, 642, 583)).toEqual({ width: 642, height: 300 })
    expect(fitInto({ width: 400, height: 1166 }, 642, 583)).toEqual({ width: 200, height: 583 })
    expect(fitInto({ width: 300, height: 200 }, 642, 583)).toEqual({ width: 300, height: 200 })
  })
})

describe('заголовки', () => {
  it('пише структурні частини великими літерами й без крапки в кінці', () => {
    expect(headingText({ kind: 'INTRO', number: null, title: 'Вступ.' }, 1)).toBe('ВСТУП')
    expect(headingText({ kind: 'CHAPTER', number: '2', title: 'Теоретичні відомості' }, 1)).toBe(
      'РОЗДІЛ 2. ТЕОРЕТИЧНІ ВІДОМОСТІ',
    )
    expect(headingText({ kind: 'APPENDIX', number: 'А', title: 'Інструкція' }, 1)).toBe('ДОДАТОК А. ІНСТРУКЦІЯ')
  })

  it('лишає підрозділи з великої літери та з номером', () => {
    expect(headingText({ kind: 'SUBSECTION', number: '2.1', title: 'Опис предметної області' }, 2)).toBe(
      '2.1 Опис предметної області',
    )
  })

  it('дозволяє перенос довгої адреси після скісної риски', () => {
    const ZW = String.fromCodePoint(0x200b)
    expect(breakableUrls('Сайт. URL: https://example.org/docs/intro (дата звернення: 01.12.2026).')).toBe(
      `Сайт. URL: https://example.org/${ZW}docs/${ZW}intro (дата звернення: 01.12.2026).`,
    )
    expect(breakableUrls('Том 1/2 без адреси')).toBe('Том 1/2 без адреси')
  })

  it('додає слова «Факультет» і «Кафедра», якщо їх не ввели', () => {
    expect(withUnitWord('Факультет', 'Електроніки та КТ')).toBe('Факультет електроніки та КТ')
    expect(withUnitWord('Кафедра', 'кафедра фізики')).toBe('кафедра фізики')
    expect(withUnitWord('Кафедра', '  ')).toBe('')
  })
})

describe('renderDocx', () => {
  it('задає аркуш А4 і поля з вимог, а титульну сторінку лишає без номера', async () => {
    const { body, zip } = await unpack(input())
    expect(body).toMatch(/<w:pgSz w:w="11906" w:h="16838"/)
    expect(body).toMatch(/<w:pgMar w:top="1134" w:right="567" w:bottom="1134" w:left="1701"/)
    expect(body).toContain('<w:titlePg/>')
    // Номер стоїть унизу праворуч; у колонтитулі титульної сторінки його немає.
    const footers = await Promise.all(zip.file(/word\/footer\d*\.xml/).map((file) => file.async('string')))
    const numbered = footers.filter((footer) => footer.includes('PAGE'))
    expect(footers).toHaveLength(2)
    expect(numbered).toHaveLength(1)
    expect(numbered[0]).toContain('<w:jc w:val="right"/>')
    expect(numbered[0]).not.toContain('Львів')
  })

  it('задає шрифт, розмір, інтервал і абзацний відступ основного тексту', async () => {
    const { styles } = await unpack(input())
    expect(styles).toContain('w:ascii="Times New Roman"')
    expect(styles).toContain('<w:sz w:val="28"/>')
    const body = styles.slice(styles.indexOf('w:styleId="Body"'))
    expect(body.slice(0, body.indexOf('</w:style>'))).toMatch(/w:line="360"[\s\S]*w:firstLine="709"[\s\S]*w:val="both"/)
    expect(styles).toContain('w:ascii="Courier New"')
  })

  it('складає титульну сторінку з даних роботи', async () => {
    const { plain, zip } = await unpack(input())
    expect(plain).toContain('Львівський національний університет імені Івана Франка')
    expect(plain).toContain('Факультет електроніки та компʼютерних технологій')
    expect(plain).toContain('Кафедра системного проєктування')
    expect(plain).toContain('Курсова робота\nРозробка програми для підтримки написання курсової\n')
    expect(plain).toContain('студент групи ФЕІ-35')
    expect(plain).not.toContain('спеціальності')
    expect(plain).toContain('___________ доц. Франко І. Я.')
    expect(plain).toContain('«___» ____________ 2026 р.')
    const footers = await Promise.all(zip.file(/word\/footer\d*\.xml/).map((file) => file.async('string')))
    expect(footers.join('')).toContain('Львів 2026')

    const withSpecialty = input()
    withSpecialty.project.specialty = '122 – Компʼютерні науки'
    expect((await unpack(withSpecialty)).plain).toContain('спеціальності 122 – Компʼютерні науки')
  })

  it('пише «Виконала» і «студентка» для студентки', async () => {
    const data = input()
    data.project.studentFemale = true
    const { plain } = await unpack(data)
    expect(plain).toContain('Виконала:')
    expect(plain).toContain('студентка групи ФЕІ-35')
  })

  it('нумерує розділи, підрозділи й додатки та прибирає крапку із заголовка', async () => {
    const { plain } = await unpack(input())
    for (const heading of ['ВСТУП', 'РОЗДІЛ 1. ПОСТАНОВКА ЗАВДАННЯ', '1.1 Вхідні дані', 'РОЗДІЛ 2. РЕАЛІЗАЦІЯ', '2.1 Архітектура', 'ДОДАТОК А. ІНСТРУКЦІЯ']) {
      expect(plain).toContain(`${heading}\n`)
    }
    expect(plain).not.toContain('ПОСТАНОВКА ЗАВДАННЯ.')
  })

  it('нумерує підписи в межах розділу, а єдину таблицю й лістинг — без номера розділу', async () => {
    const { plain } = await unpack(input())
    expect(plain).toContain('Таблиця 1 – Вхідні дані')
    expect(plain).toContain('Рис. 2.1 – Схема застосунку')
    expect(plain).toContain('Лістинг 1 – Запуск')
  })

  it('ставить номери джерел у посилання та складає список джерел', async () => {
    const { plain } = await unpack(input())
    expect(plain).toContain('Якість коду важлива [2, с. 35].')
    expect(plain).toContain('[1,2,?]')
    expect(plain).toContain('1. LeCun Y. Deep learning. Nature. 2015.')
    expect(plain).toContain('2. Мартін Р. Чистий код. Харків : Фабула, 2019. 416 с.')
  })

  it('вставляє рисунок, таблицю та лістинг моноширинним шрифтом', async () => {
    const { body, plain, zip } = await unpack(input())
    expect(zip.file(/word\/media\/.+\.png/)).toHaveLength(1)
    // 1280 × 640 пікселів зменшено до ширини тексту: 642 × 321 піксель, по 9525 одиниць EMU на піксель.
    expect(body).toContain(`cx="${642 * 9525}" cy="${321 * 9525}"`)
    expect(body).toContain('<w:tbl>')
    expect(body).toMatch(/<w:tblHeader\/>/)
    expect(plain).toContain('npm install\n    npm run dev')
    // Рядки короткого лістингу повʼязані між собою, щоб він не розривався між сторінками.
    expect(body).toMatch(/<w:pStyle w:val="Code"\/><w:keepNext\/>/)
    expect(body).toContain('w:pStyle w:val="Code"')
    expect(body).toMatch(/<w:numPr>/)
  })

  it('додає зміст із заголовками трьох рівнів і номерами сторінок', async () => {
    const { body, plain } = await unpack(input())
    expect(body).toMatch(/TOC [^<]*\\o &quot;1-3&quot;/)
    const toc = plain.slice(plain.indexOf('ЗМІСТ'), plain.indexOf('Якість коду'))
    // Після назви йде поле з номером сторінки: «PAGEREF _Toc2 \h» і сам номер.
    expect(toc).toMatch(/РОЗДІЛ 1\. ПОСТАНОВКА ЗАВДАННЯPAGEREF _Toc\d+ \\h\d+/)
    expect(toc).toMatch(/1\.1 Вхідні даніPAGEREF _Toc\d+ \\h\d+/)
  })
})
