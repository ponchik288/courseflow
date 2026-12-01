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
  /** «1», «1.2» для розділів і підрозділів; null для вступу, висновків тощо. */
  number: string | null
  children: OutlineNode[]
}

/**
 * Будує дерево структури з плаского списку розділів і розставляє нумерацію.
 * Нумеруються лише розділи (CHAPTER) та їхні підрозділи, тому після
 * додавання, видалення чи переміщення номери завжди актуальні.
 */
export function buildOutline(sections: FlatSection[]): OutlineNode[] {
  const byParent = new Map<string | null, FlatSection[]>()
  for (const s of sections) {
    const list = byParent.get(s.parentId) ?? []
    list.push(s)
    byParent.set(s.parentId, list)
  }
  for (const list of byParent.values()) list.sort((a, b) => a.position - b.position)

  let chapter = 0
  return (byParent.get(null) ?? []).map((s) => {
    const number = s.kind === 'CHAPTER' ? String(++chapter) : null
    const children = (byParent.get(s.id) ?? []).map((c, i) => ({
      ...c,
      number: number ? `${number}.${i + 1}` : null,
      children: [],
    }))
    return { ...s, number, children }
  })
}

/**
 * Зважений прогрес: P = Σ(wᵢ·cᵢ) / Σwᵢ · 100, де cᵢ ∈ {0, 1}.
 * Розділ із підрозділами сам ваги не має: рахуються його підрозділи.
 */
export function calcProgress(sections: FlatSection[]): number {
  const parents = new Set(sections.map((s) => s.parentId).filter(Boolean))
  const leaves = sections.filter((s) => !parents.has(s.id))
  const total = leaves.reduce((sum, s) => sum + s.weight, 0)
  if (total === 0) return 0
  const done = leaves.reduce((sum, s) => sum + (s.completed ? s.weight : 0), 0)
  return Math.round((done / total) * 100)
}
