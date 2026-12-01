export interface FlatSection {
  id: string
  parentId: string | null
  kind: string
  title: string
  position: number
  weight: number
  completed: boolean
}

export interface OutlineNode extends FlatSection {
  /** «1», «1.2», «1.2.1» для розділів і підрозділів, «А» для додатків, інакше null. */
  number: string | null
  /** Готовність вузла у відсотках з урахуванням усіх вкладених підрозділів. */
  progress: number
  children: OutlineNode[]
}

/** Літери для позначення додатків (без Ґ, Є, З, І, Ї, Й, О, Ч, Ь згідно з ДСТУ 3008:2015). */
const APPENDIX_LETTERS = 'АБВГДЕЖИКЛМНПРСТУФХЦШЩЮЯ'

function groupByParent(sections: FlatSection[]): Map<string | null, FlatSection[]> {
  const byParent = new Map<string | null, FlatSection[]>()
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

function collectLeaves(node: OutlineNode): FlatSection[] {
  return node.children.length === 0 ? [node] : node.children.flatMap(collectLeaves)
}

/**
 * Будує дерево структури з плаского списку розділів і розставляє нумерацію.
 * Номери не зберігаються в базі, а обчислюються за порядком, тому після
 * додавання, видалення чи переміщення розділу вони завжди актуальні.
 * Нумеруються розділи (1, 2, …), їхні підрозділи будь-якої глибини (1.1, 1.1.1)
 * та додатки (А, Б, …); вступ, висновки й інші структурні частини номера не мають.
 */
export function buildOutline(sections: FlatSection[]): OutlineNode[] {
  const byParent = groupByParent(sections)
  let chapter = 0
  let appendix = 0

  const build = (section: FlatSection, number: string | null): OutlineNode => {
    const children = (byParent.get(section.id) ?? []).map((child, index) =>
      build(child, number ? `${number}.${index + 1}` : null),
    )
    const node: OutlineNode = { ...section, number, progress: 0, children }
    node.progress = weightedShare(collectLeaves(node))
    return node
  }

  return (byParent.get(null) ?? []).map((section) => {
    if (section.kind === 'CHAPTER') return build(section, String(++chapter))
    if (section.kind === 'APPENDIX') return build(section, APPENDIX_LETTERS[appendix++] ?? null)
    return build(section, null)
  })
}

/**
 * Зважений прогрес усієї роботи: P = Σ(wᵢ·cᵢ) / Σwᵢ · 100, де cᵢ ∈ {0, 1}.
 * Розділ із підрозділами власної ваги не має: рахуються лише листки дерева.
 */
export function calcProgress(sections: FlatSection[]): number {
  const parents = new Set(sections.map((section) => section.parentId).filter(Boolean))
  return weightedShare(sections.filter((section) => !parents.has(section.id)))
}
