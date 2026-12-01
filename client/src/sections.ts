import type { OutlineNode } from './api'

/** Частини, якими керує користувач: їх можна додавати, перейменовувати, переміщувати й видаляти. */
const MANAGED_KINDS = ['CHAPTER', 'SUBSECTION', 'APPENDIX']
/** Частини без власного тексту: вони заповнюються з даних роботи або формуються автоматично. */
const NO_TEXT_KINDS = ['TITLE_PAGE', 'CONTENTS', 'SOURCES']
/** Частини, що за вимогами стоять перед розділами основної частини. */
const FRONT_KINDS = ['TITLE_PAGE', 'ABSTRACT', 'ABSTRACT_EN', 'GLOSSARY', 'CONTENTS', 'INTRO']

/** Вимоги допускають нумерацію до третього рівня: 1, 1.1, 1.1.1. */
export const MAX_DEPTH = 3

/**
 * Стандартна сторінка тексту — 1800 знаків із пробілами. Для Times New Roman 14
 * з інтервалом 1,5 і полями 30/10/20/20 мм це близько до реального заповнення аркуша.
 */
export const CHARS_PER_PAGE = 1800

export function isManaged(node: Pick<OutlineNode, 'kind'>): boolean {
  return MANAGED_KINDS.includes(node.kind)
}

export function hasText(node: Pick<OutlineNode, 'kind'>): boolean {
  return !NO_TEXT_KINDS.includes(node.kind)
}

export function isFrontPart(node: Pick<OutlineNode, 'kind'>): boolean {
  return FRONT_KINDS.includes(node.kind)
}

/** Орієнтовний обсяг у сторінках: «≈ 0,9 стор.». Порожній рядок, якщо тексту ще немає. */
export function formatPages(chars: number): string {
  if (chars === 0) return ''
  const pages = Math.max(0.1, chars / CHARS_PER_PAGE)
  return `≈ ${pages.toFixed(1).replace('.', ',')} стор.`
}

/** Обсяг проти очікуваного: «0,4 з 2,7 стор.». Порожній рядок, якщо очікуваного обсягу немає. */
export function formatVolume(chars: number, targetChars: number): string {
  if (targetChars === 0) return ''
  const pages = (value: number) => (value / CHARS_PER_PAGE).toFixed(1).replace('.', ',')
  return `${pages(chars)} з ${pages(targetChars)} стор.`
}

export interface FlatNode {
  node: OutlineNode
  /** 1 — верхній рівень, 2 — підрозділ, 3 — пункт. */
  depth: number
}

/** Дерево структури в порядку читання. */
export function flattenOutline(nodes: OutlineNode[], depth = 1): FlatNode[] {
  return nodes.flatMap((node) => [{ node, depth }, ...flattenOutline(node.children, depth + 1)])
}

/** Обсяг вузла разом з усіма підрозділами в знаках. */
export function nodeChars(node: OutlineNode): number {
  return node.charCount + node.children.reduce((sum, child) => sum + nodeChars(child), 0)
}

/** Сума ваг листків вузла: саме вона визначає частку розділу з підрозділами в готовності роботи. */
export function nodeWeight(node: OutlineNode): number {
  if (node.children.length === 0) return node.weight
  return node.children.reduce((sum, child) => sum + nodeWeight(child), 0)
}

/** Сума обсягу всіх частин роботи в знаках. */
export function totalChars(nodes: OutlineNode[]): number {
  return flattenOutline(nodes).reduce((sum, { node }) => sum + node.charCount, 0)
}

/**
 * Переставляє сусідні розділи в дереві відповідно до нового порядку ідентифікаторів.
 * Потрібно, щоб після перетягування список оновився одразу, не чекаючи відповіді сервера.
 * Розділи, яких немає в ids, лишаються на своїх місцях.
 */
export function reorderOutline(nodes: OutlineNode[], ids: string[]): OutlineNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  if (ids.every((id) => byId.has(id))) {
    const queue = ids.map((id) => byId.get(id)!)
    return nodes.map((node) => (ids.includes(node.id) ? queue.shift()! : node))
  }
  return nodes.map((node) => ({ ...node, children: reorderOutline(node.children, ids) }))
}
