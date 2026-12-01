import { captionLabel, type CaptionCounts, type CaptionKind, type SectionCaptionCounts } from './captions'
import { CHARS_PER_PAGE, NO_TEXT_KINDS, readingOrder, sectionLabel, type FlatSection, type OutlineNode } from './outline'
import { plural } from './text'

export type Severity = 'error' | 'warning' | 'note'
export type FindingGroup = 'structure' | 'format' | 'sources'

/** Зауваження автоматичної перевірки. */
export interface Finding {
  /** Код правила, яке спрацювало. */
  code: string
  severity: Severity
  group: FindingGroup
  title: string
  text: string
  /** Куди перейти, щоб виправити: адреса відносно сторінки роботи. */
  link: string
  linkLabel: string
  /** Для правила про скорочення: терміни, яких немає в переліку. */
  terms?: string[]
}

export type ReviewSection = FlatSection &
  SectionCaptionCounts & { content: unknown; charCount: number; citedSources: string[] }

export interface ReviewSource {
  id: string
  type: string
  title: string
  authors: string[]
  year: number | null
  container: string
  publisher: string
  url: string | null
  accessedAt: Date | null
}

export interface ReviewInput {
  project: {
    university: string
    faculty: string
    department: string
    student: string
    studentGroup: string
    supervisor: string
    targetPages: number
  }
  sections: ReviewSection[]
  sources: ReviewSource[]
}

interface ContentNode {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  content?: ContentNode[]
}

type Node = OutlineNode<ReviewSection>

const SEVERITY_ORDER: Record<Severity, number> = { error: 0, warning: 1, note: 2 }
/** Формулювання зауважень для кожного виду обʼєкта: рід слова в українській різний. */
const NEEDS_TITLE: Record<CaptionKind, string> = {
  figure: 'рисунок повинен мати назву',
  table: 'таблиця повинна мати назву',
  listing: 'лістинг повинен мати назву',
}
/** Як згадку про обʼєкт пишуть у дужках: «(рис. 2.1)», «(табл. 1.3)». */
const MENTION_EXAMPLE: Record<CaptionKind, string> = { figure: 'рис.', table: 'табл.', listing: 'лістинг' }
const PLACED_AFTER_MENTION: Record<CaptionKind, string> = {
  figure: 'рисунок розміщують після тексту, де його згадано вперше',
  table: 'таблицю розміщують після тексту, де її згадано вперше',
  listing: 'лістинг розміщують після тексту, де його згадано вперше',
}
/** Обʼєкт, до якого належить підпис: рисунок стоїть перед підписом, таблиця й лістинг — після. */
const OBJECT_TYPES: Record<CaptionKind, string> = { figure: 'image', table: 'table', listing: 'codeBlock' }
/** Як обʼєкт згадують у тексті: «рис. 2.1», «таблиці 1.3», «лістингу 1.1». */
const MENTION_WORDS: Record<CaptionKind, string> = {
  figure: '(?:рис\\.?|рисун\\p{L}*)',
  table: '(?:табл\\.?|таблиц\\p{L}*)',
  listing: 'лістинг\\p{L}*',
}

const ROMAN_NUMERALS = new Set(['II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'XX', 'XXI'])
/**
 * Скорочення: від двох великих літер, можливо з цифрами, окремим словом.
 * Назви файлів на кшталт README.md чи docs/FILES.md скороченнями не вважаються.
 */
const ABBREVIATION = /(?<![\p{L}\p{N}_./])\p{Lu}[\p{Lu}\p{N}]{1,9}(?![\p{L}\p{N}_]|\.\p{Ll})/gu
/** Частини, у яких скорочення не шукаються: сам перелік, титульна сторінка та англійська анотація. */
const NO_ABBREVIATION_KINDS = ['GLOSSARY', 'TITLE_PAGE', 'ABSTRACT_EN']
const MAX_TERMS = 30

const blocksOf = (section: ReviewSection): ContentNode[] => {
  const doc = section.content as ContentNode | null
  return doc && doc.type === 'doc' ? (doc.content ?? []) : []
}

/** Вузли, діти яких стоять в одному рядку: фрагменти тексту зʼєднуються без розділювача. */
const INLINE_PARENTS = new Set(['paragraph', 'caption', 'codeBlock'])

/** Текст вузла без оформлення. Лістинги за бажанням пропускаються: у коді свої правила написання. */
function plainText(node: ContentNode, skipCode = false): string {
  if (typeof node.text === 'string') return node.text
  if (node.type === 'hardBreak') return '\n'
  if (skipCode && node.type === 'codeBlock') return ''
  const separator = INLINE_PARENTS.has(node.type ?? '') ? '' : '\n'
  return (node.content ?? []).map((child) => plainText(child, skipCode)).join(separator)
}

/** Увесь текст розділу; порожній рядок, якщо тексту ще немає. */
const sectionText = (section: ReviewSection, skipCode = false) =>
  blocksOf(section)
    .map((block) => plainText(block, skipCode))
    .join('\n')

function visit(nodes: ContentNode[], callback: (node: ContentNode) => void) {
  for (const node of nodes) {
    callback(node)
    if (node.content) visit(node.content, callback)
  }
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const editorLink = (node: Node) => ({ link: `editor/${node.id}`, linkLabel: 'Відкрити розділ' })

/** Скорочення в тексті: великі літери окремим словом, без римських чисел. */
export function findAbbreviations(text: string): string[] {
  return (text.match(ABBREVIATION) ?? []).filter(
    (token) => !ROMAN_NUMERALS.has(token) && (token.match(/\p{Lu}/gu) ?? []).length >= 2,
  )
}

function titlePageRule({ project }: ReviewInput): Finding[] {
  const fields: [string, string][] = [
    [project.university, 'університет'],
    [project.faculty, 'факультет'],
    [project.department, 'кафедра'],
    [project.student, 'прізвище та імʼя студента'],
    [project.studentGroup, 'група'],
    [project.supervisor, 'науковий керівник'],
  ]
  const missing = fields.filter(([value]) => !value.trim()).map(([, label]) => label)
  if (missing.length === 0) return []
  return [
    {
      code: 'title-page',
      severity: 'error',
      group: 'structure',
      title: 'Не заповнено дані титульної сторінки',
      text: `Бракує: ${missing.join(', ')}.`,
      link: 'export',
      linkLabel: 'Заповнити',
    },
  ]
}

function structureRules(input: ReviewInput, nodes: Node[]): Finding[] {
  const findings: Finding[] = []
  const leaves = nodes.filter((node) => node.children.length === 0)

  for (const node of leaves) {
    if (NO_TEXT_KINDS.includes(node.kind) || node.charCount > 0) continue
    findings.push({
      code: 'empty-part',
      severity: 'error',
      group: 'structure',
      title: `Порожня частина: ${sectionLabel(node)}`,
      text: 'У цій частині ще немає тексту.',
      ...editorLink(node),
    })
  }

  const chapters = nodes.filter((node) => node.kind === 'CHAPTER').length
  if (chapters < 4) {
    findings.push({
      code: 'chapters-missing',
      severity: 'warning',
      group: 'structure',
      title: `Розділів основної частини: ${chapters} із чотирьох`,
      text: 'Вимоги передбачають чотири розділи: постановка завдання, теоретичні відомості, реалізація проєкту, тестування.',
      link: 'outline',
      linkLabel: 'Відкрити структуру',
    })
  }

  const repo = nodes.find((node) => node.kind === 'REPO_LINK')
  if (repo && repo.charCount > 0 && !/github\.com\/[\w.-]+\/[\w.-]+/i.test(sectionText(repo))) {
    findings.push({
      code: 'repo-link',
      severity: 'error',
      group: 'structure',
      title: 'Немає адреси репозиторію на GitHub',
      text: `У частині «${repo.title}» має бути покликання виду https://github.com/користувач/репозиторій.`,
      ...editorLink(repo),
    })
  }

  const abstract = nodes.find((node) => node.kind === 'ABSTRACT_EN')
  if (abstract && abstract.charCount > 0) {
    const text = sectionText(abstract)
    const cyrillic = (text.match(/\p{Script=Cyrillic}/gu) ?? []).length
    const latin = (text.match(/\p{Script=Latin}/gu) ?? []).length
    if (cyrillic > latin * 0.25) {
      findings.push({
        code: 'abstract-language',
        severity: 'warning',
        group: 'structure',
        title: 'Abstract має бути англійською мовою',
        text: 'У перекладі анотації багато кириличного тексту.',
        ...editorLink(abstract),
      })
    }
  }

  for (const node of nodes) {
    if (!/[.]\s*$/.test(node.title)) continue
    findings.push({
      code: 'title-period',
      severity: 'warning',
      group: 'structure',
      title: `Заголовок закінчується крапкою: ${sectionLabel(node)}`,
      text: 'Заголовки пишуть без крапки в кінці. В експортованому документі крапку буде прибрано.',
      link: 'outline',
      linkLabel: 'Відкрити структуру',
    })
  }

  const open = leaves.filter((node) => node.kind !== 'CONTENTS' && !node.completed).length
  if (open > 0) {
    findings.push({
      code: 'not-completed',
      severity: 'note',
      group: 'structure',
      title: `Не позначено завершеними: ${open} ${plural(open, 'частина', 'частини', 'частин')}`,
      text: 'Позначка «Розділ завершено» ставиться після вичитки тексту.',
      link: 'outline',
      linkLabel: 'Відкрити структуру',
    })
  }

  const pages = input.sections.reduce((sum, section) => sum + section.charCount, 0) / CHARS_PER_PAGE
  if (pages < input.project.targetPages * 0.8) {
    findings.push({
      code: 'volume',
      severity: 'note',
      group: 'structure',
      title: `Обсяг тексту ≈ ${pages.toFixed(1).replace('.', ',')} стор. із ${input.project.targetPages}`,
      text: 'Тексту менше, ніж 80 % цільового обсягу роботи.',
      link: 'outline',
      linkLabel: 'Відкрити структуру',
    })
  }
  return findings
}

/** Правила оформлення рисунків, таблиць і лістингів в одному розділі. */
function captionRules(node: Node, prefix: string | null, counts: CaptionCounts, totals: CaptionCounts): Finding[] {
  const findings: Finding[] = []
  const blocks = blocksOf(node)
  const where = sectionLabel(node)
  const warn = (code: string, title: string, text: string) =>
    findings.push({ code, severity: 'warning', group: 'format', title, text, ...editorLink(node) })
  const isCaption = (block: ContentNode | undefined, kind: CaptionKind) =>
    block?.type === 'caption' && block.attrs?.kind === kind

  let before = ''
  blocks.forEach((block, index) => {
    if (block.type === 'caption') {
      const kind = String(block.attrs?.kind) as CaptionKind
      if (!(kind in OBJECT_TYPES)) return
      counts[kind] += 1
      const label = captionLabel(kind, prefix, counts[kind], totals[kind])
      const number = label.split(' ').pop()!

      if (!plainText(block).trim()) {
        findings.push({
          code: 'caption-empty',
          severity: 'error',
          group: 'format',
          title: `Підпис без назви: ${label}`,
          text: `${where}: ${NEEDS_TITLE[kind]}.`,
          ...editorLink(node),
        })
      }
      // Рисунок стоїть перед своїм підписом, таблиця й лістинг — після.
      const neighbour = blocks[index + (kind === 'figure' ? -1 : 1)]
      if (neighbour?.type !== OBJECT_TYPES[kind]) {
        warn('caption-without-object', `Підпис без обʼєкта: ${label}`, `${where}: поруч із підписом немає того, що він підписує.`)
      }
      const mention = new RegExp(`${MENTION_WORDS[kind]}\\s*${escapeRegExp(number)}(?![\\d.]*\\d)`, 'iu')
      if (!mention.test(before)) {
        warn(
          'not-mentioned',
          `Немає згадки в тексті перед обʼєктом: ${label}`,
          `${where}: ${PLACED_AFTER_MENTION[kind]}, наприклад «…(${MENTION_EXAMPLE[kind]} ${number})».`,
        )
      }
    }
    if (block.type === 'image' && !isCaption(blocks[index + 1], 'figure')) {
      warn('object-without-caption', 'Рисунок без підпису', `${where}: під рисунком має стояти підпис «Рис. N – Назва».`)
    }
    if (block.type === 'table' && !isCaption(blocks[index - 1], 'table')) {
      warn('object-without-caption', 'Таблиця без підпису', `${where}: над таблицею має стояти підпис «Таблиця N – Назва».`)
    }
    if (block.type === 'codeBlock' && !isCaption(blocks[index - 1], 'listing')) {
      warn('object-without-caption', 'Лістинг без підпису', `${where}: над кодом має стояти підпис «Лістинг N – Назва».`)
    }
    before += `${plainText(block)}\n`
  })

  if (blocks.at(-1)?.type === 'codeBlock') {
    warn(
      'ends-with-listing',
      `Частина закінчується лістингом: ${where}`,
      'Після фрагмента коду потрібен текст або коментар: завершувати підрозділ лістингом не рекомендовано.',
    )
  }
  return findings
}

function citationRules(node: Node, sources: Map<string, ReviewSource>): Finding[] {
  const findings: Finding[] = []
  let broken = 0
  let booksWithoutPages = 0
  visit(blocksOf(node), (item) => {
    if (item.type !== 'citation') return
    const ids = Array.isArray(item.attrs?.sourceIds) ? (item.attrs.sourceIds as unknown[]) : []
    if (ids.length === 0 || ids.some((id) => typeof id !== 'string' || !sources.has(id))) broken += 1
    const single = ids.length === 1 && typeof ids[0] === 'string' ? sources.get(ids[0]) : undefined
    if (single?.type === 'BOOK' && !String(item.attrs?.pages ?? '').trim()) booksWithoutPages += 1
  })
  const where = sectionLabel(node)
  if (broken > 0) {
    findings.push({
      code: 'citation-broken',
      severity: 'error',
      group: 'sources',
      title: `Посилання на видалене джерело: ${where}`,
      text: `У тексті ${broken} ${plural(broken, 'посилання', 'посилання', 'посилань')} зі знаком «?». Замініть джерело або приберіть посилання.`,
      ...editorLink(node),
    })
  }
  if (booksWithoutPages > 0) {
    findings.push({
      code: 'book-pages',
      severity: 'note',
      group: 'sources',
      title: `Посилання на книгу без сторінок: ${where}`,
      text: 'Для книжок та інших великих джерел у посиланні вказують сторінки, наприклад [4, с. 35].',
      ...editorLink(node),
    })
  }
  return findings
}

/** Чого бракує для повного бібліографічного опису джерела. */
function missingSourceFields(source: ReviewSource): string[] {
  const missing: string[] = []
  // Стандарти, методичні матеріали та сайти авторів можуть не мати.
  const authored = source.type === 'ARTICLE' || source.type === 'BOOK'
  if (authored && source.authors.length === 0) missing.push('автори')
  if (source.type !== 'WEBSITE' && source.year === null) missing.push('рік')
  if (source.type === 'ARTICLE' && !source.container.trim()) missing.push('назва журналу')
  if (source.type === 'BOOK' && !source.publisher.trim()) missing.push('видавництво')
  if (source.type === 'WEBSITE' && !source.url) missing.push('адреса')
  if (source.type === 'WEBSITE' && !source.accessedAt) missing.push('дата звернення')
  return missing
}

const shortTitle = (title: string) => (title.length > 60 ? `${title.slice(0, 57)}…` : title)

function sourceRules({ sources, sections }: ReviewInput): Finding[] {
  const link = { link: 'sources', linkLabel: 'Відкрити літературу' }
  if (sources.length === 0) {
    return [
      {
        code: 'sources-missing',
        severity: 'error',
        group: 'sources',
        title: 'Список використаних джерел порожній',
        text: 'Додайте джерела й поставте на них посилання в тексті.',
        ...link,
      },
    ]
  }
  const findings: Finding[] = []
  const cited = new Set(sections.flatMap((section) => section.citedSources))
  const uncited = sources.filter((source) => !cited.has(source.id))
  if (uncited.length > 0) {
    findings.push({
      code: 'source-uncited',
      severity: 'warning',
      group: 'sources',
      title: `Джерела без посилань у тексті: ${uncited.length}`,
      text: `На кожне джерело списку має бути посилання. Без посилань: ${uncited
        .slice(0, 5)
        .map((source) => `«${shortTitle(source.title)}»`)
        .join(', ')}${uncited.length > 5 ? ' та інші' : ''}.`,
      ...link,
    })
  }
  for (const source of sources) {
    const missing = missingSourceFields(source)
    if (missing.length === 0) continue
    findings.push({
      code: 'source-incomplete',
      severity: 'warning',
      group: 'sources',
      title: `Неповний опис джерела: «${shortTitle(source.title)}»`,
      text: `Для бібліографічного опису бракує: ${missing.join(', ')}.`,
      ...link,
    })
  }
  return findings
}

/** Скорочення, які трапляються в тексті, але відсутні в переліку умовних позначень. */
function glossaryRule(nodes: Node[]): Finding[] {
  const glossary = nodes.find((node) => node.kind === 'GLOSSARY')
  if (!glossary) return []
  const known = new Set(findAbbreviations(sectionText(glossary)))
  const frequency = new Map<string, number>()
  for (const node of nodes) {
    if (NO_ABBREVIATION_KINDS.includes(node.kind)) continue
    for (const term of findAbbreviations(sectionText(node, true))) {
      if (!known.has(term)) frequency.set(term, (frequency.get(term) ?? 0) + 1)
    }
  }
  if (frequency.size === 0) return []
  const terms = [...frequency.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'uk'))
    .slice(0, MAX_TERMS)
    .map(([term]) => term)
  return [
    {
      code: 'abbreviations',
      severity: 'warning',
      group: 'structure',
      title: `У переліку скорочень немає: ${terms.length} ${plural(terms.length, 'скорочення', 'скорочення', 'скорочень')}`,
      text: `У тексті трапляються ${terms.join(', ')}. Усі скорочення мають бути розшифровані в переліку умовних позначень.`,
      link: `editor/${glossary.id}`,
      linkLabel: 'Відкрити перелік',
      terms,
    },
  ]
}

/**
 * Автоматична перевірка готовності за «Вимогами до курсової роботи».
 * Кожне правило дивиться на знімок роботи й повертає зауваження; результат
 * відсортовано за важливістю: помилки, попередження, примітки.
 */
export function reviewProject(input: ReviewInput): Finding[] {
  const nodes = readingOrder(input.sections)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const sources = new Map(input.sources.map((source) => [source.id, source]))
  const totals: CaptionCounts = { figure: 0, table: 0, listing: 0 }
  for (const section of input.sections) {
    totals.figure += section.figureCount
    totals.table += section.tableCount
    totals.listing += section.listingCount
  }

  const findings = [...titlePageRule(input), ...structureRules(input, nodes), ...glossaryRule(nodes)]

  // Підписи нумеруються в межах розділу верхнього рівня, тому лічильники скидаються на кожному з них.
  let counts: CaptionCounts = { figure: 0, table: 0, listing: 0 }
  let prefix: string | null = null
  for (const node of nodes) {
    if (!node.parentId || !byId.has(node.parentId)) {
      counts = { figure: 0, table: 0, listing: 0 }
      prefix = node.number
    }
    findings.push(...captionRules(node, prefix, counts, totals), ...citationRules(node, sources))
  }
  findings.push(...sourceRules(input))

  // Стабільне сортування зберігає порядок частин роботи всередині кожного рівня важливості.
  return findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
}
