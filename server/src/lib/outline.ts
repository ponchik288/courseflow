export interface FlatSection {
  id: string
  parentId: string | null
  kind: string
  title: string
  position: number
  weight: number
  completed: boolean
}

/** Вузол дерева структури: поля розділу з бази плюс обчислені номер і готовність. */
export type OutlineNode<T extends FlatSection = FlatSection> = T & {
  /** «1», «1.2», «1.2.1» для розділів і підрозділів, «А» для додатків, інакше null. */
  number: string | null
  /** Готовність вузла у відсотках з урахуванням усіх вкладених підрозділів. */
  progress: number
  children: OutlineNode<T>[]
}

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

/** Зважена частка завершених листків: Σ(wᵢ·cᵢ) / Σwᵢ · 100. */
function weightedShare(leaves: FlatSection[]): number {
  const total = leaves.reduce((sum, leaf) => sum + leaf.weight, 0)
  if (total === 0) {
    // Якщо ваги не задані, усі листки вважаються рівноцінними.
    if (leaves.length === 0) return 0
    return Math.round((leaves.filter((leaf) => leaf.completed).length / leaves.length) * 100)
  }
  const done = leaves.reduce((sum, leaf) => sum + (leaf.completed ? leaf.weight : 0), 0)
  return Math.round((done / total) * 100)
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
export function buildOutline<T extends FlatSection>(sections: T[]): OutlineNode<T>[] {
  const byParent = groupByParent(sections)
  let chapter = 0
  let appendix = 0

  const build = (section: T, number: string | null): OutlineNode<T> => {
    const children = (byParent.get(section.id) ?? []).map((child, index) =>
      build(child, number ? `${number}.${index + 1}` : null),
    )
    const node: OutlineNode<T> = { ...section, number, progress: 0, children }
    node.progress = weightedShare(collectLeaves(node))
    return node
  }

  return (byParent.get(null) ?? []).map((section) => {
    if (section.kind === 'CHAPTER') return build(section, String(++chapter))
    if (section.kind === 'APPENDIX') return build(section, APPENDIX_LETTERS[appendix++] ?? null)
    return build(section, null)
  })
}

/** Розділи в порядку читання: спершу сам розділ, потім його підрозділи. */
export function readingOrder<T extends FlatSection>(sections: T[]): OutlineNode<T>[] {
  const flatten = (nodes: OutlineNode<T>[]): OutlineNode<T>[] => nodes.flatMap((node) => [node, ...flatten(node.children)])
  return flatten(buildOutline(sections))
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
 * Зважений прогрес усієї роботи: P = Σ(wᵢ·cᵢ) / Σwᵢ · 100, де cᵢ ∈ {0, 1}.
 * Розділ із підрозділами власної ваги не має: рахуються лише листки дерева.
 */
export function calcProgress(sections: FlatSection[]): number {
  const parents = new Set(sections.map((section) => section.parentId).filter(Boolean))
  return weightedShare(sections.filter((section) => !parents.has(section.id)))
}
