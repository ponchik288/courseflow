/*
 * Перетворює текст у спрощеному Markdown на документ редактора. Потрібно, щоб наповнювати
 * роботу з текстових файлів: демонстраційні дані та перенесення вже написаного тексту.
 *
 * Що підтримується:
 *   абзаци, розділені порожнім рядком; **жирний** і *курсив*;
 *   посилання на джерела: [@ключ], [@ключ1; @ключ2], [@ключ, с. 35];
 *   списки: рядки з «- » або «1. »;
 *   рисунок:  ![Назва рисунка](файл.png)
 *   таблиця:  рядок «Таблиця: Назва», під ним таблиця з вертикальними рисками;
 *   лістинг:  рядок «Лістинг: Назва», під ним код між рядками ```.
 */

export interface DocNode {
  type: string
  text?: string
  attrs?: Record<string, unknown>
  marks?: { type: string }[]
  content?: DocNode[]
}

export interface MarkdownContext {
  /** Ідентифікатор джерела за ключем із тексту. */
  source: (key: string) => string
  /** Адреса завантаженого зображення за назвою файлу. */
  image: (file: string) => string
}

const NBSP = '\u00a0'
const INLINE = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[@([^\]]+)\]/g
const CAPTION = /^(Таблиця|Лістинг):\s*(.+)$/
const IMAGE = /^!\[(.*)\]\((.+)\)$/
const BULLET = /^[-*]\s+(.*)$/
const ORDERED = /^\d+[.)]\s+(.*)$/
const FENCE = /^```/
const TABLE_DIVIDER = /^[\s|:-]+$/

const text = (value: string, mark?: string): DocNode =>
  mark ? { type: 'text', text: value, marks: [{ type: mark }] } : { type: 'text', text: value }

/** «@lecun2015; @martin2019, с. 35» → ключі джерел і сторінки. */
function citation(body: string, ctx: MarkdownContext): DocNode {
  const [, keys, pages = ''] = body.match(/^(.*?)(?:,\s*с\.\s*(.+))?$/)!
  const sourceIds = keys
    .split(';')
    .map((key) => key.trim().replace(/^@/, ''))
    .filter(Boolean)
    .map(ctx.source)
  return { type: 'citation', attrs: { sourceIds, pages: pages.trim() } }
}

/** Рядковий вміст: текст з оформленням і посилання на джерела. */
export function inline(source: string, ctx: MarkdownContext): DocNode[] {
  const nodes: DocNode[] = []
  let last = 0
  const pushText = (value: string) => {
    if (value) nodes.push(text(value))
  }
  for (const match of source.matchAll(INLINE)) {
    let before = source.slice(last, match.index)
    // Перед посиланням ставиться нерозривний пробіл, щоб «[3]» не переносилося на новий рядок окремо.
    if (match[3] !== undefined) before = before.replace(/ $/, NBSP)
    pushText(before)
    if (match[1] !== undefined) nodes.push(text(match[1], 'bold'))
    else if (match[2] !== undefined) nodes.push(text(match[2], 'italic'))
    else nodes.push(citation(match[3], ctx))
    last = match.index + match[0].length
  }
  pushText(source.slice(last))
  return nodes
}

const withContent = (type: string, content: DocNode[], attrs?: Record<string, unknown>): DocNode => ({
  type,
  ...(attrs ? { attrs } : {}),
  ...(content.length > 0 ? { content } : {}),
})

const paragraph = (source: string, ctx: MarkdownContext) => withContent('paragraph', inline(source.trim(), ctx))

function table(lines: string[], ctx: MarkdownContext): DocNode {
  const rows = lines.map((line) =>
    line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((cell) => cell.trim()),
  )
  const hasHeader = rows.length > 1 && TABLE_DIVIDER.test(lines[1])
  const body = hasHeader ? [rows[0], ...rows.slice(2)] : rows
  return {
    type: 'table',
    content: body.map((cells, rowIndex) => ({
      type: 'tableRow',
      content: cells.map((cell) => ({
        type: hasHeader && rowIndex === 0 ? 'tableHeader' : 'tableCell',
        content: [paragraph(cell, ctx)],
      })),
    })),
  }
}

function list(type: 'bulletList' | 'orderedList', items: string[], ctx: MarkdownContext): DocNode {
  return { type, content: items.map((item) => ({ type: 'listItem', content: [paragraph(item, ctx)] })) }
}

/** Чи починає рядок новий блок, а не продовжує абзац. */
const startsBlock = (line: string) =>
  FENCE.test(line) || CAPTION.test(line) || IMAGE.test(line.trim()) || line.startsWith('|') || BULLET.test(line) || ORDERED.test(line)

export function markdownToDoc(markdown: string, ctx: MarkdownContext): DocNode {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const content: DocNode[] = []
  let index = 0

  /** Забирає поспіль рядки, що відповідають умові. */
  const take = (matches: (line: string) => boolean): string[] => {
    const taken: string[] = []
    while (index < lines.length && matches(lines[index])) taken.push(lines[index++])
    return taken
  }

  while (index < lines.length) {
    const line = lines[index]
    const trimmed = line.trim()
    if (!trimmed) {
      index += 1
    } else if (FENCE.test(line)) {
      index += 1
      const code = take((candidate) => !FENCE.test(candidate)).join('\n')
      index += 1
      content.push(withContent('codeBlock', code ? [text(code)] : []))
    } else if (CAPTION.test(trimmed)) {
      const [, word, title] = trimmed.match(CAPTION)!
      content.push(withContent('caption', inline(title, ctx), { kind: word === 'Таблиця' ? 'table' : 'listing' }))
      index += 1
    } else if (IMAGE.test(trimmed)) {
      const [, title, file] = trimmed.match(IMAGE)!
      content.push({ type: 'image', attrs: { src: ctx.image(file) } })
      content.push(withContent('caption', inline(title, ctx), { kind: 'figure' }))
      index += 1
    } else if (line.startsWith('|')) {
      content.push(table(take((candidate) => candidate.startsWith('|')), ctx))
    } else if (BULLET.test(line)) {
      content.push(list('bulletList', take((candidate) => BULLET.test(candidate)).map((item) => item.match(BULLET)![1]), ctx))
    } else if (ORDERED.test(line)) {
      content.push(list('orderedList', take((candidate) => ORDERED.test(candidate)).map((item) => item.match(ORDERED)![1]), ctx))
    } else {
      // Абзац: рядки до порожнього або до початку іншого блока зливаються в один.
      const first = lines[index++]
      const rest = take((candidate) => candidate.trim() !== '' && !startsBlock(candidate))
      content.push(paragraph([first, ...rest].map((part) => part.trim()).join(' '), ctx))
    }
  }
  return { type: 'doc', content }
}
