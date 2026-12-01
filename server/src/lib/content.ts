/** Вузол документа редактора Tiptap (ProseMirror) у форматі JSON. */
interface ContentNode {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  content?: ContentNode[]
}

export interface ContentStats {
  /** Кількість знаків тексту разом із пробілами. */
  charCount: number
  wordCount: number
  figureCount: number
  tableCount: number
  listingCount: number
  /** Ідентифікатори джерел, на які посилається текст, у порядку першої появи. */
  citedSources: string[]
}

const CAPTION_FIELDS: Record<string, 'figureCount' | 'tableCount' | 'listingCount'> = {
  figure: 'figureCount',
  table: 'tableCount',
  listing: 'listingCount',
}

/** Чи схоже значення на документ редактора: обʼєкт із type: 'doc'. */
export function isDocument(value: unknown): value is ContentNode {
  return typeof value === 'object' && value !== null && (value as ContentNode).type === 'doc'
}

/**
 * Обходить документ редактора й рахує обсяг тексту та підписи до рисунків, таблиць і лістингів.
 * Викликається під час кожного збереження розділу; результат зберігається поруч із вмістом,
 * тому оцінка обсягу роботи та нумерація підписів не потребують повторного читання текстів.
 */
export function analyzeContent(content: unknown): ContentStats {
  const stats: ContentStats = {
    charCount: 0,
    wordCount: 0,
    figureCount: 0,
    tableCount: 0,
    listingCount: 0,
    citedSources: [],
  }
  if (!isDocument(content)) return stats

  // Фрагменти тексту в порядку читання; межі блоків позначаються пробілом,
  // щоб останнє слово абзацу не зливалося з першим словом наступного.
  const parts: string[] = []

  const visit = (node: ContentNode) => {
    if (typeof node.text === 'string') {
      stats.charCount += node.text.length
      parts.push(node.text)
      return
    }
    if (node.type === 'caption') {
      const field = CAPTION_FIELDS[String(node.attrs?.kind)]
      if (field) stats[field] += 1
    }
    if (node.type === 'citation' && Array.isArray(node.attrs?.sourceIds)) {
      for (const id of node.attrs.sourceIds) {
        if (typeof id === 'string' && !stats.citedSources.includes(id)) stats.citedSources.push(id)
      }
    }
    if (node.content) {
      for (const child of node.content) visit(child)
      parts.push(' ')
    } else if (node.type === 'hardBreak') {
      // Рядковий елемент без вмісту (посилання на джерело) слів не розділяє, а перенос рядка — так.
      parts.push(' ')
    }
  }

  visit(content)
  stats.wordCount = parts.join('').split(/\s+/).filter(Boolean).length
  return stats
}
