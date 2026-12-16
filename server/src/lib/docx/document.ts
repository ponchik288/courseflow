import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  TableOfContents,
  TextRun,
} from 'docx'
import { estimatePageNumbersWith } from 'docx/layout'
import type { CaptionCounts, SectionCaptionCounts } from '../captions'
import { buildOutline, type FlatSection, type OutlineNode } from '../outline'
import { convertContent, type Block, type ContentContext, type StoredImage } from './content'
import { mm, PROFILE } from './profile'
import { numbering, STYLE, styles } from './styles'

export interface ExportProject {
  topic: string
  type: string
  ministry: string
  university: string
  faculty: string
  department: string
  specialty: string
  student: string
  studentGroup: string
  studentFemale: boolean
  supervisor: string
  supervisorTitle: string
  city: string
  year: number
}

export type ExportSection = FlatSection & SectionCaptionCounts & { content: unknown }

export interface ExportInput {
  project: ExportProject
  sections: ExportSection[]
  /** Джерела в порядку списку використаних джерел, уже з бібліографічним описом. */
  sources: { id: string; reference: string }[]
  /** Зображення роботи за ідентифікатором. */
  images: Map<string, StoredImage>
}

type Node = OutlineNode<ExportSection>

const WORK_TITLES: Record<string, string> = {
  COURSEWORK: 'Курсова робота',
  BACHELOR: 'Бакалаврська робота',
  MASTER: 'Магістерська робота',
}

/** «Електроніки та…» → «Факультет електроніки та…»; значення, що вже починається зі слова, не змінюється. */
export function withUnitWord(word: string, value: string): string {
  const text = value.trim()
  if (!text || text.toLowerCase().startsWith(word.toLowerCase())) return text
  return `${word} ${text[0].toLowerCase()}${text.slice(1)}`
}

/** Заголовок без крапки в кінці: так вимагають правила оформлення. */
const cleanTitle = (title: string) => title.trim().replace(/\.+$/, '')

/** Текст заголовка частини роботи в тому вигляді, в якому він стоїть у документі. */
export function headingText(node: Pick<Node, 'kind' | 'number' | 'title'>, depth: number): string {
  const title = cleanTitle(node.title)
  if (depth > 1) return `${node.number ?? ''} ${title}`.trim()
  if (node.kind === 'CHAPTER') return `РОЗДІЛ ${node.number}. ${title}`.toUpperCase()
  if (node.kind === 'APPENDIX') return `ДОДАТОК ${node.number}. ${title}`.toUpperCase()
  return title.toUpperCase()
}

/** Титульна сторінка: відступ після рядка — 8 пт, між блоками — ще два порожні рядки. */
const TITLE_SPACING = { line: 160, block: 1290 }
/** Лінія для підпису від руки. */
const SIGNATURE_LINE = '_'.repeat(11)

interface TitleLineOptions {
  bold?: boolean
  underline?: boolean
  /** Рядок правого блока: виконавець, керівник і дата. */
  right?: boolean
  /** З цього рядка починається новий блок сторінки. */
  block?: boolean
}

const titleLine = (text: string, { bold, underline, right, block }: TitleLineOptions = {}) =>
  new Paragraph({
    style: STYLE.centered,
    alignment: right ? AlignmentType.RIGHT : undefined,
    spacing: { before: block ? TITLE_SPACING.block : undefined, after: TITLE_SPACING.line },
    children: [new TextRun({ text, bold, underline: underline ? {} : undefined })],
  })

/**
 * Титульна сторінка за зразком, прийнятим на факультеті: угорі університет і кафедра, посередині
 * вид і тема роботи, праворуч виконавець і керівник із місцем для підписів і дати.
 * Місто й рік стоять у нижньому колонтитулі першої сторінки, тому лишаються внизу аркуша
 * незалежно від довжини теми.
 */
function titlePage(project: ExportProject): Paragraph[] {
  const lines = [
    project.ministry,
    project.university,
    withUnitWord('Факультет', project.faculty),
    withUnitWord('Кафедра', project.department),
  ].filter(Boolean)
  const supervisor = `${project.supervisorTitle} ${project.supervisor}`.trim()

  return [
    ...lines.map((line) => titleLine(line)),
    titleLine(WORK_TITLES[project.type] ?? WORK_TITLES.COURSEWORK, { bold: true, block: true }),
    titleLine(cleanTitle(project.topic)),
    titleLine(project.studentFemale ? 'Виконала:' : 'Виконав:', { right: true, block: true }),
    ...[
      `${project.studentFemale ? 'студентка' : 'студент'} групи ${project.studentGroup}`,
      project.specialty && `спеціальності ${project.specialty}`,
      `${SIGNATURE_LINE} ${project.student}`,
      'Науковий керівник:',
      `${SIGNATURE_LINE} ${supervisor}`,
      `«___» ____________ ${project.year} р.`,
    ]
      .filter(Boolean)
      .map((line) => titleLine(line.trim(), { right: true })),
  ]
}

/** Зміст: заголовок і поле Word, заповнене заголовками трьох рівнів із номерами сторінок. */
function contents(): Block[] {
  return [
    new Paragraph({
      style: STYLE.centered,
      pageBreakBefore: true,
      spacing: { after: PROFILE.lineSpacing },
      children: [new TextRun({ text: 'ЗМІСТ', bold: true })],
    }),
    new TableOfContents('Зміст', { hyperlink: true, headingStyleRange: '1-3' }) as unknown as Block,
  ]
}

const HEADING_LEVELS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3]

function heading(node: Node, depth: number): Paragraph {
  return new Paragraph({
    heading: HEADING_LEVELS[Math.min(depth, 3) - 1],
    // Структурні частини й розділи починаються з нової сторінки; англійська анотація
    // стоїть на одній сторінці з українською.
    pageBreakBefore: depth === 1 && node.kind !== 'ABSTRACT_EN',
    spacing: node.kind === 'ABSTRACT_EN' ? { before: PROFILE.lineSpacing * 2 } : undefined,
    children: [new TextRun(headingText(node, depth))],
  })
}

/** Невидимий знак, після якого Word може перенести рядок. */
const ZERO_WIDTH_SPACE = String.fromCodePoint(0x200b)

/**
 * Дозволяє переносити довгі адреси після скісної риски. Без цього адреса цілком переходить
 * на новий рядок, а попередній рядок, вирівняний за шириною, розтягується.
 */
export function breakableUrls(text: string): string {
  return text.replace(/https?:\/\/\S+/g, (url) => url.replace(/(?<=[^/:])\/(?=[^/])/g, `/${ZERO_WIDTH_SPACE}`))
}

function referenceList(sources: ExportInput['sources']): Paragraph[] {
  return sources.map(
    (source, index) =>
      new Paragraph({ style: STYLE.body, children: [new TextRun(breakableUrls(`${index + 1}. ${source.reference}`))] }),
  )
}

const zero = (): CaptionCounts => ({ figure: 0, table: 0, listing: 0 })

/** Збирає документ Word з усієї роботи: титульна сторінка, зміст, тексти розділів і список джерел. */
export function buildDocument({ project, sections, sources, images }: ExportInput): Document {
  const totals = zero()
  for (const section of sections) {
    totals.figure += section.figureCount
    totals.table += section.tableCount
    totals.listing += section.listingCount
  }
  const sourceNumbers = new Map(sources.map((source, index) => [source.id, index + 1]))
  let lists = 0

  const render = (node: Node, depth: number, ctx: ContentContext): Block[] => {
    if (node.kind === 'TITLE_PAGE') return []
    if (node.kind === 'CONTENTS') return contents()
    const own = node.kind === 'SOURCES' ? referenceList(sources) : convertContent(node.content, ctx)
    return [heading(node, depth), ...own, ...node.children.flatMap((child) => render(child, depth + 1, ctx))]
  }

  const body = buildOutline(sections).flatMap((root) =>
    // Рисунки, таблиці й лістинги нумеруються заново в кожному розділі та додатку.
    render(root, 1, {
      sourceNumbers,
      images,
      captions: { prefix: root.number, counts: zero(), totals },
      nextList: () => (lists += 1),
    }),
  )

  const pageNumber = new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: [PageNumber.CURRENT] })] })

  return new Document({
    title: project.topic,
    creator: project.student,
    description: 'Документ сформовано застосунком CourseFlow',
    styles,
    numbering,
    // Номери сторінок у змісті розраховуються під час експорту, тому Word не просить оновлювати поля.
    pageNumbers: estimatePageNumbersWith({ guess: true }),
    sections: [
      {
        properties: {
          page: {
            size: PROFILE.page,
            margin: { ...PROFILE.margin, header: mm(10), footer: mm(10) },
          },
          // Титульна сторінка входить у нумерацію, але номер на ній не ставиться.
          titlePage: true,
        },
        headers: { default: new Header({ children: [pageNumber] }), first: new Header({ children: [new Paragraph('')] }) },
        footers: {
          first: new Footer({ children: [titleLine(`${project.city} ${project.year}`, { bold: true, underline: true })] }),
        },
        children: [...titlePage(project), ...body],
      },
    ],
  })
}

/** Готовий файл DOCX. */
export async function renderDocx(input: ExportInput): Promise<Buffer> {
  return Packer.toBuffer(buildDocument(input))
}
