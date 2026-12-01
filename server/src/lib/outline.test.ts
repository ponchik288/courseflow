import { describe, expect, it } from 'vitest'
import {
  buildOutline,
  calcProgress,
  exactProgress,
  findNode,
  sectionDepth,
  sectionLabel,
  type FlatSection,
} from './outline'
import { COURSEWORK_TEMPLATE, type TemplateNode } from './template'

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

  it('підтримує третій рівень вкладеності: 1.1.1, 1.1.2', () => {
    const tree = buildOutline([
      s({ id: 'a' }),
      s({ id: 'a1', parentId: 'a', kind: 'SUBSECTION' }),
      s({ id: 'a1x', parentId: 'a1', kind: 'SUBSECTION', position: 0 }),
      s({ id: 'a1y', parentId: 'a1', kind: 'SUBSECTION', position: 1 }),
    ])
    expect(tree[0].children[0].children.map((n) => n.number)).toEqual(['1.1.1', '1.1.2'])
  })

  it('позначає додатки літерами А, Б незалежно від нумерації розділів', () => {
    const tree = buildOutline([
      s({ id: 'ch', position: 0 }),
      s({ id: 'app1', kind: 'APPENDIX', position: 1 }),
      s({ id: 'app2', kind: 'APPENDIX', position: 2 }),
    ])
    expect(tree.map((n) => n.number)).toEqual(['1', 'А', 'Б'])
  })

  it('рахує готовність розділу за вагами його підрозділів', () => {
    const tree = buildOutline([
      s({ id: 'ch' }),
      s({ id: 'ch1', parentId: 'ch', weight: 5, completed: true }),
      s({ id: 'ch2', parentId: 'ch', weight: 15 }),
      s({ id: 'intro', kind: 'INTRO', position: 1, weight: 9, completed: true }),
    ])
    expect(tree.map((n) => [n.id, n.progress])).toEqual([
      ['ch', 25],
      ['intro', 100],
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

  it('без заданих ваг вважає розділи рівноцінними', () => {
    expect(
      calcProgress([
        s({ id: 'a', completed: true }),
        s({ id: 'b' }),
        s({ id: 'c' }),
        s({ id: 'd' }),
      ]),
    ).toBe(25)
  })
})

describe('готовність за обсягом тексту', () => {
  // Цільовий обсяг 10 сторінок = 18 000 знаків; ваги 25 і 75 ділять його на 4500 і 13 500.
  const sections = (chars: number, completed = false) => [
    s({ id: 'intro', kind: 'INTRO', weight: 25, charCount: chars, completed }),
    s({ id: 'ch', weight: 75, position: 1 }),
  ]

  it('ділить цільовий обсяг між частинами пропорційно до ваг', () => {
    const tree = buildOutline(sections(0), 10)
    expect(tree.map((n) => n.targetChars)).toEqual([4500, 13500])
  })

  it('зараховує написаний текст пропорційно, але не більше 90 % розділу', () => {
    expect(buildOutline(sections(2250), 10)[0].progress).toBe(45)
    expect(buildOutline(sections(4500), 10)[0].progress).toBe(90)
    expect(buildOutline(sections(99_000), 10)[0].progress).toBe(90)
    // 25 % ваги × 0,45 виконання ≈ 11 % усієї роботи.
    expect(calcProgress(sections(2250), 10)).toBe(11)
    expect(exactProgress(sections(2250), 10)).toBeCloseTo(11.25)
  })

  it('дає 100 % лише після позначки «завершено»', () => {
    expect(buildOutline(sections(100, true), 10)[0].progress).toBe(100)
    expect(calcProgress(sections(100, true), 10)).toBe(25)
  })

  it('не очікує тексту від титульної сторінки, змісту та списку джерел', () => {
    const tree = buildOutline(
      [
        s({ id: 'title', kind: 'TITLE_PAGE', weight: 10, charCount: 5000 }),
        s({ id: 'sources', kind: 'SOURCES', weight: 10, position: 1 }),
        s({ id: 'intro', kind: 'INTRO', weight: 80, position: 2 }),
      ],
      10,
    )
    expect(tree.map((n) => [n.targetChars, n.progress])).toEqual([
      [0, 0],
      [0, 0],
      [14400, 0],
    ])
  })

  it('підсумовує очікуваний обсяг розділу з його підрозділів', () => {
    const tree = buildOutline(
      [
        s({ id: 'ch' }),
        s({ id: 'ch1', parentId: 'ch', kind: 'SUBSECTION', weight: 20, charCount: 3600 }),
        s({ id: 'ch2', parentId: 'ch', kind: 'SUBSECTION', weight: 30, position: 1 }),
        s({ id: 'end', kind: 'CONCLUSION', weight: 50, position: 1 }),
      ],
      10,
    )
    expect(tree[0].targetChars).toBe(9000)
    // Перший підрозділ написано повністю (0,9), другий порожній: (20 × 0,9) / 50 = 36 %.
    expect(tree[0].progress).toBe(36)
  })

  it('без цільового обсягу рахує лише позначки', () => {
    expect(calcProgress(sections(99_000))).toBe(0)
    expect(buildOutline(sections(99_000))[0].targetChars).toBe(0)
  })
})

describe('sectionLabel', () => {
  it('додає номер до назви розділу, підрозділу й додатка', () => {
    expect(sectionLabel({ kind: 'CHAPTER', number: '2', title: 'Теорія' })).toBe('Розділ 2. Теорія')
    expect(sectionLabel({ kind: 'SUBSECTION', number: '2.1', title: 'Опис' })).toBe('2.1 Опис')
    expect(sectionLabel({ kind: 'APPENDIX', number: 'А', title: 'Запуск' })).toBe('Додаток А. Запуск')
    expect(sectionLabel({ kind: 'INTRO', number: null, title: 'Вступ' })).toBe('Вступ')
  })
})

describe('COURSEWORK_TEMPLATE', () => {
  const flatten = (nodes: TemplateNode[]): TemplateNode[] =>
    nodes.flatMap((node) => [node, ...flatten(node.children ?? [])])

  it('має ваги частин без підрозділів, що в сумі дають 100', () => {
    const leaves = flatten(COURSEWORK_TEMPLATE).filter((node) => !node.children?.length)
    expect(leaves.reduce((sum, node) => sum + node.weight, 0)).toBe(100)
  })

  it('містить обовʼязкові частини у порядку з вимог до курсової', () => {
    expect(COURSEWORK_TEMPLATE.map((node) => node.kind)).toEqual([
      'TITLE_PAGE',
      'ABSTRACT',
      'ABSTRACT_EN',
      'GLOSSARY',
      'CONTENTS',
      'INTRO',
      'CHAPTER',
      'CHAPTER',
      'CHAPTER',
      'CHAPTER',
      'CONCLUSION',
      'REPO_LINK',
      'SOURCES',
      'APPENDIX',
    ])
  })
})

describe('sectionDepth', () => {
  it('рахує рівень вкладеності від розділу верхнього рівня', () => {
    const sections = [
      { id: 'a', parentId: null },
      { id: 'a1', parentId: 'a' },
      { id: 'a1x', parentId: 'a1' },
    ]
    expect(sectionDepth(sections, 'a')).toBe(1)
    expect(sectionDepth(sections, 'a1')).toBe(2)
    expect(sectionDepth(sections, 'a1x')).toBe(3)
  })
})

describe('findNode', () => {
  it('знаходить вкладений вузол разом із його номером', () => {
    const tree = buildOutline([
      s({ id: 'a' }),
      s({ id: 'a1', parentId: 'a', kind: 'SUBSECTION' }),
      s({ id: 'a1x', parentId: 'a1', kind: 'SUBSECTION' }),
    ])
    expect(findNode(tree, 'a1x')?.number).toBe('1.1.1')
    expect(findNode(tree, 'missing')).toBeNull()
  })
})
