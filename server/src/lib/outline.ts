export interface FlatSection {
  id: string
  parentId: string | null
  kind: string
  title: string
  position: number
  weight: number
  completed: boolean
  /** Обсяг тексту в знаках. Потрібен лише тоді, коли готовність рахується за обсягом. */
  charCount?: number
}

/** Вузол дерева структури: поля розділу з бази плюс обчислені номер, готовність і очікуваний обсяг. */
export type OutlineNode<T extends FlatSection = FlatSection> = T & {
  /** «1», «1.2», «1.2.1» для розділів і підрозділів, «А» для додатків, інакше null. */
  number: string | null
  /** Готовність вузла у відсотках з урахуванням усіх вкладених підрозділів. */
  progress: number
  /** Скільки знаків очікується у вузлі разом із підрозділами; 0, якщо цільовий обсяг не задано. */
  targetChars: number
  children: OutlineNode<T>[]
}

/** Стандартна сторінка тексту — 1800 знаків із пробілами. */
export const CHARS_PER_PAGE = 1800

/** Частини без власного тексту: їхню готовність визначає лише позначка «завершено». */
export const NO_TEXT_KINDS = ['TITLE_PAGE', 'CONTENTS', 'SOURCES']

/**
 * Написаний текст дає щонайбільше 90 % готовності розділу. Останні 10 % додає
 * позначка «завершено», яку студент ставить після вичитки: обсяг ще не означає якість.
 */
const TEXT_SHARE = 0.9

/** Літери для позначення додатків (без Ґ, Є, З, І, Ї, Й, О, Ч, Ь згідно з ДСТУ 3008:2015). */
const APPENDIX_LETTERS = 'АБВГДЕЖИКЛМНПРСТУФХЦШЩЮЯ'

function groupByParent<T extends FlatSection>(sections: T[]): Map<string | null, T[]> {
  const byParent = new Map<string | null, T[]>()
  for (const section of sections) {
    const siblings = byParent.get(section.parentId) ?? []
    siblings.push(section)
    byParent.set(section.parentId, siblings)
  }
  for (const siblings of byParent.values()) siblings.sort((a, b) => a.position - b.position)
  return byParent
}

/** Листки дерева: розділи без підрозділів. Лише вони мають вагу у формулі готовності. */
function leavesOf<T extends FlatSection>(sections: T[]): T[] {
  const parents = new Set(sections.map((section) => section.parentId).filter(Boolean))
  return sections.filter((section) => !parents.has(section.id))
}

interface LeafProgress {
  weight: number
  /** Очікуваний обсяг у знаках: частка цільового обсягу роботи, пропорційна вазі. */
  target: number
  /** Частка виконання cᵢ від 0 до 1. */
  completion: number
}

/**
 * Модель готовності. Для кожного листка визначає вагу wᵢ, очікуваний обсяг і частку виконання cᵢ:
 * завершений розділ дає 1, незавершений — до 0,9 пропорційно написаному тексту.
 * Якщо цільовий обсяг не задано (targetPages = 0), cᵢ ∈ {0, 1}.
 */
function progressModel(sections: FlatSection[], targetPages: number): Map<string, LeafProgress> {
  const leaves = leavesOf(sections)
  const totalWeight = leaves.reduce((sum, leaf) => sum + leaf.weight, 0)
  // Якщо ваги не задані, усі листки вважаються рівноцінними.
  const total = totalWeight === 0 ? leaves.length : totalWeight
  const model = new Map<string, LeafProgress>()
  for (const leaf of leaves) {
    const weight = totalWeight === 0 ? 1 : leaf.weight
    const target = NO_TEXT_KINDS.includes(leaf.kind) ? 0 : Math.round((targetPages * CHARS_PER_PAGE * weight) / total)
    let completion = 0
    if (leaf.completed) completion = 1
    else if (target > 0) completion = TEXT_SHARE * Math.min(1, (leaf.charCount ?? 0) / target)
    model.set(leaf.id, { weight, target, completion })
  }
  return model
}

/** Зважена готовність набору листків у відсотках: Σ(wᵢ·cᵢ) / Σwᵢ · 100. */
function weightedShare(leaves: LeafProgress[]): number {
  if (leaves.length === 0) return 0
  const total = leaves.reduce((sum, leaf) => sum + leaf.weight, 0)
  // Листки з нульовою вагою (наприклад, зміст) між собою рівноцінні.
  if (total === 0) return (leaves.reduce((sum, leaf) => sum + leaf.completion, 0) / leaves.length) * 100
  return (leaves.reduce((sum, leaf) => sum + leaf.weight * leaf.completion, 0) / total) * 100
}

function collectLeaves<T extends FlatSection>(node: OutlineNode<T>): FlatSection[] {
  return node.children.length === 0 ? [node] : node.children.flatMap(collectLeaves)
}

/**
 * Будує дерево структури з плаского списку розділів і розставляє нумерацію.
 * Номери не зберігаються в базі, а обчислюються за порядком, тому після
 * додавання, видалення чи переміщення розділу вони завжди актуальні.
 * Нумеруються розділи (1, 2, …), їхні підрозділи будь-якої глибини (1.1, 1.1.1)
 * та додатки (А, Б, …); вступ, висновки й інші структурні частини номера не мають.
 */
export function buildOutline<T extends FlatSection>(sections: T[], targetPages = 0): OutlineNode<T>[] {
  const byParent = groupByParent(sections)
  const model = progressModel(sections, targetPages)
  let chapter = 0
  let appendix = 0

  const build = (section: T, number: string | null): OutlineNode<T> => {
    const children = (byParent.get(section.id) ?? []).map((child, index) =>
      build(child, number ? `${number}.${index + 1}` : null),
    )
    const node: OutlineNode<T> = { ...section, number, progress: 0, targetChars: 0, children }
    const leaves = collectLeaves(node).map((leaf) => model.get(leaf.id)!)
    node.progress = Math.round(weightedShare(leaves))
    node.targetChars = leaves.reduce((sum, leaf) => sum + leaf.target, 0)
    return node
  }

  return (byParent.get(null) ?? []).map((section) => {
    if (section.kind === 'CHAPTER') return build(section, String(++chapter))
    if (section.kind === 'APPENDIX') return build(section, APPENDIX_LETTERS[appendix++] ?? null)
    return build(section, null)
  })
}

/** Назва розділу з номером: «Розділ 1. …», «1.2 …», «Додаток А. …». */
export function sectionLabel(node: { kind: string; number: string | null; title: string }): string {
  if (!node.number) return node.title
  if (node.kind === 'CHAPTER') return `Розділ ${node.number}. ${node.title}`
  if (node.kind === 'APPENDIX') return `Додаток ${node.number}. ${node.title}`
  return `${node.number} ${node.title}`
}

/** Розділи в порядку читання: спершу сам розділ, потім його підрозділи. */
export function readingOrder<T extends FlatSection>(sections: T[], targetPages = 0): OutlineNode<T>[] {
  const flatten = (nodes: OutlineNode<T>[]): OutlineNode<T>[] => nodes.flatMap((node) => [node, ...flatten(node.children)])
  return flatten(buildOutline(sections, targetPages))
}

/** Шукає вузол у дереві за ідентифікатором. */
export function findNode<T extends FlatSection>(nodes: OutlineNode<T>[], id: string): OutlineNode<T> | null {
  for (const node of nodes) {
    if (node.id === id) return node
    const nested = findNode(node.children, id)
    if (nested) return nested
  }
  return null
}

/** Рівень вкладеності розділу: 1 для розділу верхнього рівня, 2 для підрозділу і так далі. */
export function sectionDepth(sections: Pick<FlatSection, 'id' | 'parentId'>[], id: string): number {
  const parents = new Map(sections.map((section) => [section.id, section.parentId]))
  let depth = 1
  for (let parent = parents.get(id); parent; parent = parents.get(parent)) depth += 1
  return depth
}

/**
 * Готовність усієї роботи без округлення: P = Σ(wᵢ·cᵢ) / Σwᵢ · 100.
 * Розділ із підрозділами власної ваги не має: рахуються лише листки дерева.
 */
export function exactProgress(sections: FlatSection[], targetPages = 0): number {
  return weightedShare([...progressModel(sections, targetPages).values()])
}

/** Готовність усієї роботи в цілих відсотках. */
export function calcProgress(sections: FlatSection[], targetPages = 0): number {
  return Math.round(exactProgress(sections, targetPages))
}
