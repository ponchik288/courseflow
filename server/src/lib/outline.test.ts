import { describe, expect, it } from 'vitest'
import { buildOutline, calcProgress, type FlatSection } from './outline'

const s = (over: Partial<FlatSection> & { id: string }): FlatSection => ({
  parentId: null,
  kind: 'CHAPTER',
  title: over.id,
  position: 0,
  weight: 0,
  completed: false,
  ...over,
})

describe('buildOutline', () => {
  it('нумерує лише розділи та підрозділи за порядком position', () => {
    const tree = buildOutline([
      s({ id: 'intro', kind: 'INTRO', position: 0 }),
      s({ id: 'b', position: 2 }),
      s({ id: 'a', position: 1 }),
      s({ id: 'a2', parentId: 'a', kind: 'SUBSECTION', position: 1 }),
      s({ id: 'a1', parentId: 'a', kind: 'SUBSECTION', position: 0 }),
    ])
    expect(tree.map((n) => [n.id, n.number])).toEqual([
      ['intro', null],
      ['a', '1'],
      ['b', '2'],
    ])
    expect(tree[1].children.map((n) => [n.id, n.number])).toEqual([
      ['a1', '1.1'],
      ['a2', '1.2'],
    ])
  })
})

describe('calcProgress', () => {
  it('повертає 0 для порожньої структури', () => {
    expect(calcProgress([])).toBe(0)
  })

  it('рахує зважену частку завершених розділів', () => {
    expect(
      calcProgress([
        s({ id: 'intro', kind: 'INTRO', weight: 10, completed: true }),
        s({ id: 'ch', weight: 0 }),
        s({ id: 'ch1', parentId: 'ch', weight: 15, completed: true }),
        s({ id: 'ch2', parentId: 'ch', weight: 75 }),
      ]),
    ).toBe(25)
  })

  it('ігнорує власну вагу розділу, який має підрозділи', () => {
    expect(
      calcProgress([
        s({ id: 'ch', weight: 50, completed: true }),
        s({ id: 'ch1', parentId: 'ch', weight: 10 }),
      ]),
    ).toBe(0)
  })
})
