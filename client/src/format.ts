import type { OutlineNode } from './api'

/** Форма слова для числа: 1 день, 2 дні, 5 днів, 11 днів, 21 день. */
export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

export interface DeadlineInfo {
  label: string
  tone: 'muted' | 'warning' | 'danger'
}

const DAY_MS = 86_400_000

/**
 * Скільки днів лишилося до терміну; останній тиждень і прострочення виділяються кольором.
 * Рахуються календарні дні: термін зберігається як північ за UTC, а «сьогодні» — це дата за місцевим
 * часом. Так само рахує сервер, тому число тут і на сторінці плану збігається в будь-яку годину доби.
 */
export function deadlineInfo(deadline: string | null, now: Date = new Date()): DeadlineInfo | null {
  if (!deadline) return null
  const date = new Date(deadline)
  const deadlineDay = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((deadlineDay - today) / DAY_MS)
  if (days < 0) return { label: 'термін минув', tone: 'danger' }
  if (days === 0) return { label: 'термін сьогодні', tone: 'danger' }
  return {
    label: `${days} ${plural(days, 'день', 'дні', 'днів')} до терміну`,
    tone: days <= 7 ? 'warning' : 'muted',
  }
}

/**
 * «14 грудня»; рік додається лише тоді, коли він не поточний.
 * Термін зберігається як північ за UTC, тому й показуємо дату за UTC:
 * інакше в частині часових поясів вона зсувалася б на день назад.
 */
export function formatDate(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  const sameYear = date.getUTCFullYear() === now.getFullYear()
  return date.toLocaleDateString('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: sameYear ? undefined : 'numeric',
    timeZone: 'UTC',
  })
}

/** «2 грудня, 00:50» за місцевим часом — для подій із точним часом, наприклад репетицій. */
export function formatDateTime(iso: string): string {
  const moment = new Date(iso)
  const day = moment.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })
  const time = moment.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })
  return `${day}, ${time}`
}

/** «14 груд.» — коротка дата для осей графіка й таблиць. */
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

/** Сьогоднішній день за місцевим часом у форматі «2026-12-14», як у полях дат. */
export function todayIso(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Число з десятковою комою: 2.5 → «2,5». */
export function decimal(value: number, digits = 1): string {
  return value.toFixed(digits).replace('.', ',')
}

/** Назва розділу з номером: «Розділ 1. …», «1.2 …», «Додаток А. …». */
export function sectionLabel(node: Pick<OutlineNode, 'kind' | 'number' | 'title'>): string {
  if (!node.number) return node.title
  if (node.kind === 'CHAPTER') return `Розділ ${node.number}. ${node.title}`
  if (node.kind === 'APPENDIX') return `Додаток ${node.number}. ${node.title}`
  return `${node.number} ${node.title}`
}

/** Листки дерева структури: саме вони мають вагу й позначку «завершено». */
export function flattenLeaves(nodes: OutlineNode[]): OutlineNode[] {
  return nodes.flatMap((node) => (node.children.length > 0 ? flattenLeaves(node.children) : [node]))
}

/** Частини, які застосунок формує сам, тому їх не позначають як завершені вручну. */
export function isAutoSection(node: Pick<OutlineNode, 'kind'>): boolean {
  return node.kind === 'CONTENTS'
}
