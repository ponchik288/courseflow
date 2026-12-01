import {
  AlignmentType,
  ExternalHyperlink,
  ImageRun,
  LineRuleType,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type IRunOptions,
  type ParagraphChild,
} from 'docx'
import { captionLabel, type CaptionCounts, type CaptionKind } from '../captions'
import { citationLabel } from '../citations'
import { fitInto, imageSize } from './imageSize'
import { PROFILE, TEXT_HEIGHT, TEXT_WIDTH } from './profile'
import { LIST, STYLE } from './styles'

/** Вузол документа редактора Tiptap у форматі JSON. */
export interface ContentNode {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  content?: ContentNode[]
}

export type Block = Paragraph | Table

export interface StoredImage {
  mime: string
  data: Uint8Array
}

/** Усе, що потрібно для перетворення тексту одного розділу. */
export interface ContentContext {
  /** Номери джерел у списку використаних джерел. */
  sourceNumbers: Map<string, number>
  /** Зображення роботи за ідентифікатором. */
  images: Map<string, StoredImage>
  captions: {
    /** Номер розділу або літера додатка, в межах якого йде нумерація. */
    prefix: string | null
    /** Скільки підписів кожного виду вже є в цьому розділі; збільшується під час обходу. */
    counts: CaptionCounts
    /** Скільки підписів кожного виду є в усій роботі. */
    totals: CaptionCounts
  }
  /** Номер наступного нумерованого списку: кожен список рахує пункти з одиниці. */
  nextList: () => number
}

/** У документі Word 1 піксель (96 точок на дюйм) дорівнює 15 твіпам. */
const TWIPS_PER_PIXEL = 15
const MAX_IMAGE_WIDTH = Math.floor(TEXT_WIDTH / TWIPS_PER_PIXEL)
/** Рисунок займає щонайбільше 60 % висоти аркуша, щоб на сторінці вмістився і його підпис. */
const MAX_IMAGE_HEIGHT = Math.floor((TEXT_HEIGHT * 0.6) / TWIPS_PER_PIXEL)

const CAPTION_STYLES: Record<CaptionKind, string> = {
  figure: STYLE.figureCaption,
  table: STYLE.objectCaption,
  listing: STYLE.objectCaption,
}

interface BlockOptions {
  /** Стиль абзаців: основний текст або текст у клітинці таблиці. */
  style: string
  /** Оформлення всіх фрагментів тексту, наприклад жирний шрифт у заголовках таблиці. */
  run?: IRunOptions
  alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]
  /** Рівень вкладеності списку, всередині якого стоїть блок. */
  listLevel?: number
}

const BODY: BlockOptions = { style: STYLE.body }

function runOptions(node: ContentNode, base: IRunOptions = {}): { options: IRunOptions; link: string | null } {
  let options: IRunOptions = { ...base }
  let link: string | null = null
  for (const mark of node.marks ?? []) {
    if (mark.type === 'bold') options = { ...options, bold: true }
    if (mark.type === 'italic') options = { ...options, italics: true }
    if (mark.type === 'underline') options = { ...options, underline: {} }
    if (mark.type === 'link' && typeof mark.attrs?.href === 'string') link = mark.attrs.href
  }
  return { options, link }
}

/** Рядковий вміст абзацу: текст з оформленням, переноси рядків, посилання на джерела. */
function inline(nodes: ContentNode[] | undefined, ctx: ContentContext, base?: IRunOptions): ParagraphChild[] {
  const children: ParagraphChild[] = []
  for (const node of nodes ?? []) {
    if (node.type === 'text' && typeof node.text === 'string') {
      const { options, link } = runOptions(node, base)
      const run = new TextRun({ ...options, text: node.text })
      // Гіперпосилання лишається чорним: документ призначений для друку.
      children.push(/^https?:\/\//i.test(link ?? '') ? new ExternalHyperlink({ link: link!, children: [run] }) : run)
    } else if (node.type === 'hardBreak') {
      children.push(new TextRun({ ...base, break: 1 }))
    } else if (node.type === 'citation') {
      const ids = Array.isArray(node.attrs?.sourceIds) ? node.attrs.sourceIds.filter((id) => typeof id === 'string') : []
      const pages = typeof node.attrs?.pages === 'string' ? node.attrs.pages : ''
      children.push(new TextRun({ ...base, text: citationLabel(ids, pages, ctx.sourceNumbers) }))
    }
  }
  return children
}

/** Текст вузла без оформлення: потрібен для лістингів. */
function plainText(node: ContentNode): string {
  if (typeof node.text === 'string') return node.text
  return (node.content ?? []).map(plainText).join('')
}

function captionParagraph(node: ContentNode, ctx: ContentContext): Paragraph {
  const kind = String(node.attrs?.kind) as CaptionKind
  const { captions } = ctx
  captions.counts[kind] += 1
  const label = captionLabel(kind, captions.prefix, captions.counts[kind], captions.totals[kind])
  return new Paragraph({
    style: CAPTION_STYLES[kind] ?? STYLE.objectCaption,
    children: [new TextRun(`${label} – `), ...inline(node.content, ctx)],
  })
}

function imageParagraph(node: ContentNode, ctx: ContentContext): Paragraph {
  // Адреса зображення має вигляд /api/projects/<робота>/images/<зображення>.
  const id = String(node.attrs?.src ?? '').split('/').pop() ?? ''
  const image = ctx.images.get(id)
  const size = image ? imageSize(image.data) : null
  if (!image || !size) {
    return new Paragraph({ style: STYLE.figure, children: [new TextRun('[рисунок недоступний]')] })
  }
  return new Paragraph({
    style: STYLE.figure,
    children: [
      new ImageRun({
        type: image.mime === 'image/png' ? 'png' : 'jpg',
        data: image.data,
        transformation: fitInto(size, MAX_IMAGE_WIDTH, MAX_IMAGE_HEIGHT),
      }),
    ],
  })
}

/** Лістинг до такої кількості рядків не розривається між сторінками. */
const KEEP_TOGETHER_LINES = 30

/** Лістинг: кожен рядок коду стає окремим абзацом моноширинним шрифтом. */
function codeParagraphs(node: ContentNode): Paragraph[] {
  const lines = plainText(node).replace(/\t/g, '    ').replace(/\n$/, '').split('\n')
  const last = lines.length - 1
  return lines.map(
    (line, index) =>
      new Paragraph({
        style: STYLE.code,
        // Короткий лістинг тримається на одній сторінці разом зі своїм підписом.
        keepNext: lines.length <= KEEP_TOGETHER_LINES && index < last,
        // Після останнього рядка — невеликий відступ до наступного абзацу.
        spacing: index === last ? { after: 120 } : undefined,
        children: [new TextRun(line)],
      }),
  )
}

const span = (cell: ContentNode, attribute: 'colspan' | 'rowspan') => Math.max(1, Number(cell.attrs?.[attribute]) || 1)

function table(node: ContentNode, ctx: ContentContext): Block[] {
  const rows = node.content ?? []
  const columns = Math.max(1, ...rows.map((row) => (row.content ?? []).reduce((sum, cell) => sum + span(cell, 'colspan'), 0)))
  const columnWidth = Math.floor(TEXT_WIDTH / columns)

  const result = new Table({
    width: { size: columnWidth * columns, type: WidthType.DXA },
    columnWidths: Array<number>(columns).fill(columnWidth),
    rows: rows.map((row) => {
      const cells = row.content ?? []
      const isHeader = cells.length > 0 && cells.every((cell) => cell.type === 'tableHeader')
      return new TableRow({
        // Рядок заголовків повторюється на кожній сторінці, якщо таблиця переходить на наступну.
        tableHeader: isHeader,
        cantSplit: true,
        children: cells.map((cell) => {
          const header = cell.type === 'tableHeader'
          const content = blocks(cell.content, ctx, {
            style: STYLE.tableText,
            run: header ? { bold: true } : undefined,
            alignment: header ? AlignmentType.CENTER : undefined,
          })
          return new TableCell({
            width: { size: columnWidth * span(cell, 'colspan'), type: WidthType.DXA },
            columnSpan: span(cell, 'colspan') > 1 ? span(cell, 'colspan') : undefined,
            rowSpan: span(cell, 'rowspan') > 1 ? span(cell, 'rowspan') : undefined,
            verticalAlign: header ? VerticalAlign.CENTER : VerticalAlign.TOP,
            margins: { top: 40, bottom: 40, left: 100, right: 100 },
            children: content.length > 0 ? content : [new Paragraph({ style: STYLE.tableText })],
          })
        }),
      })
    }),
  })
  // Після таблиці — вузький порожній рядок: Word не дозволяє абзацу починатися впритул до неї.
  const spacer = new Paragraph({ style: STYLE.tableText, spacing: { line: 120, lineRule: LineRuleType.EXACT } })
  return [result, spacer]
}

function list(node: ContentNode, ctx: ContentContext, options: BlockOptions): Block[] {
  const ordered = node.type === 'orderedList'
  const reference = ordered ? LIST.decimal : LIST.dash
  const level = Math.min(2, options.listLevel ?? 0)
  const instance = ordered ? ctx.nextList() : 0
  const indent = { left: PROFILE.indent + LIST.step * (level + 1), hanging: LIST.step }
  const result: Block[] = []

  for (const item of node.content ?? []) {
    let numbered = false
    for (const child of item.content ?? []) {
      if (child.type === 'paragraph') {
        result.push(
          new Paragraph({
            style: options.style,
            alignment: options.alignment,
            // Номер або тире має лише перший абзац пункту; наступні продовжують його з тим самим відступом.
            numbering: numbered ? undefined : { reference, level, instance },
            indent: numbered ? { left: indent.left } : indent,
            children: inline(child.content, ctx, options.run),
          }),
        )
        numbered = true
      } else {
        result.push(...blocks([child], ctx, { ...options, listLevel: level + 1 }))
      }
    }
  }
  return result
}

function blocks(nodes: ContentNode[] | undefined, ctx: ContentContext, options: BlockOptions): Block[] {
  const result: Block[] = []
  for (const node of nodes ?? []) {
    switch (node.type) {
      case 'paragraph':
        result.push(
          new Paragraph({ style: options.style, alignment: options.alignment, children: inline(node.content, ctx, options.run) }),
        )
        break
      case 'caption':
        result.push(captionParagraph(node, ctx))
        break
      case 'image':
        result.push(imageParagraph(node, ctx))
        break
      case 'codeBlock':
        result.push(...codeParagraphs(node))
        break
      case 'table':
        result.push(...table(node, ctx))
        break
      case 'bulletList':
      case 'orderedList':
        result.push(...list(node, ctx, options))
        break
      default:
        // Невідомий вузол не має ламати експорт: його текст потрапляє в документ звичайним абзацом.
        if (node.content) result.push(...blocks(node.content, ctx, options))
    }
  }
  return result
}

/** Перетворює текст розділу з формату редактора на абзаци й таблиці документа Word. */
export function convertContent(content: unknown, ctx: ContentContext): Block[] {
  const doc = content as ContentNode | null
  if (!doc || doc.type !== 'doc') return []
  return blocks(doc.content, ctx, BODY)
}
