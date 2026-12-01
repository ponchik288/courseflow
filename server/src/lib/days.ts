/*
 * Календарні дні. День зберігається як дата з північчю за UTC: саме так PostgreSQL
 * повертає тип DATE, а різниця між двома такими датами завжди кратна добі.
 */

const DAY_MS = 86_400_000

/** Календарний день моменту часу за місцевим часом сервера. */
export function localDay(moment: Date = new Date()): Date {
  return new Date(Date.UTC(moment.getFullYear(), moment.getMonth(), moment.getDate()))
}

/** День дати, збереженої як північ за UTC (термін здачі, дата завдання). */
export function utcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

export function addDays(day: Date, count: number): Date {
  return new Date(day.getTime() + count * DAY_MS)
}

/** Скільки днів від from до to; відʼємне число, якщо to раніше. */
export function diffDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS)
}

/** «2026-12-14». */
export function isoDay(day: Date): string {
  return day.toISOString().slice(0, 10)
}

/** «14 грудня» — для повідомлень, які складає сервер. */
export function formatDay(day: Date): string {
  return day.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', timeZone: 'UTC' })
}
