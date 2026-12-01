import { BookOpen, ClipboardCheck, FileDown, ListTree, PenLine, Presentation, type LucideIcon } from 'lucide-react'

export interface Stage {
  /** Частина адреси сторінки: /projects/:id/<path> */
  path: string
  title: string
  hint: string
  icon: LucideIcon
}

/**
 * Маршрут курсової: етапи в тому порядку, в якому студент проходить їх від плану до захисту.
 * Цей список — єдине джерело для бічного меню, схеми маршруту на огляді та командної палітри.
 */
export const STAGES: Stage[] = [
  { path: 'outline', title: 'Структура', hint: 'Розділи за вимогами факультету', icon: ListTree },
  { path: 'sources', title: 'Література', hint: 'Пошук джерел і бібліографія', icon: BookOpen },
  { path: 'editor', title: 'Написання', hint: 'Текст, рисунки, таблиці, лістинги', icon: PenLine },
  { path: 'review', title: 'Перевірка', hint: 'Готовність за правилами оформлення', icon: ClipboardCheck },
  { path: 'export', title: 'Експорт', hint: 'Документ Word для друку', icon: FileDown },
  { path: 'defense', title: 'Захист', hint: 'Слайди, доповідь, запитання', icon: Presentation },
]

/** Сторінки роботи поза маршрутом. */
export const TASKS_PAGE = { path: 'tasks', title: 'План і темп' }

/** Назва сторінки роботи за останнім сегментом адреси. */
export function projectPageTitle(segment: string | undefined): string | null {
  if (!segment) return null
  if (segment === TASKS_PAGE.path) return TASKS_PAGE.title
  return STAGES.find((stage) => stage.path === segment)?.title ?? null
}
