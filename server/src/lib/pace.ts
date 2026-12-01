import { addDays, diffDays, isoDay } from './days'
import { CHARS_PER_PAGE } from './outline'

export interface PacePoint {
  /** День у форматі «2026-12-14». */
  day: string
  /** Готовність у відсотках. */
  value: number
}

/** Дані графіка темпу: планова лінія, фактична готовність по днях і підсумкові показники. */
export interface Pace {
  start: string
  deadline: string | null
  today: string
  /** Рівномірний рух від 0 % у день створення роботи до 100 % у день терміну. Порожньо без терміну. */
  planned: PacePoint[]
  /** Готовність на кінець кожного дня від створення роботи до сьогодні. */
  actual: PacePoint[]
  /** Скільки відсотків мало б бути готово сьогодні за рівномірного темпу. */
  expected: number | null
  /** Відставання в днях: додатне — робота позаду плану, відʼємне — попереду. */
  lagDays: number | null
  /** Днів до терміну; відʼємне число, якщо термін минув. */
  daysLeft: number | null
  /** Скільки сторінок на день треба писати, щоб набрати цільовий обсяг до терміну. */
  pagesPerDay: number | null
}

export interface PaceInput {
  /** День створення роботи. */
  start: Date
  deadline: Date | null
  today: Date
  /** Поточна готовність у відсотках. */
  progress: number
  /** Журнал готовності: по одному запису на день, коли в роботі щось змінювалося. */
  log: { day: Date; progress: number }[]
  totalChars: number
  targetPages: number
}

const round1 = (value: number) => Math.round(value * 10) / 10

/**
 * Фактична готовність по днях. Журнал містить лише дні зі змінами, тому проміжні дні
 * заповнюються останнім відомим значенням: поки студент не писав, готовність не росла.
 */
function dailyActual({ start, today, progress, log }: PaceInput): PacePoint[] {
  const byDay = new Map(log.map((entry) => [isoDay(entry.day), entry.progress]))
  const points: PacePoint[] = []
  let value = 0
  for (let day = start; day <= today; day = addDays(day, 1)) {
    value = byDay.get(isoDay(day)) ?? value
    points.push({ day: isoDay(day), value: round1(value) })
  }
  // Сьогоднішня точка завжди показує поточний стан, навіть якщо журнал ще не оновився.
  if (points.length > 0) points[points.length - 1].value = round1(progress)
  return points
}

export function buildPace(input: PaceInput): Pace {
  const { start, deadline, today, progress } = input
  const base = { start: isoDay(start), today: isoDay(today), actual: dailyActual(input) }
  if (!deadline) {
    return { ...base, deadline: null, planned: [], expected: null, lagDays: null, daysLeft: null, pagesPerDay: null }
  }

  const span = diffDays(start, deadline)
  const elapsed = diffDays(start, today)
  const daysLeft = diffDays(today, deadline)

  // Термін у день створення роботи: увесь план припадає на один день.
  const expected = span <= 0 ? 100 : Math.min(100, Math.max(0, (elapsed / span) * 100))
  const planned =
    span <= 0
      ? [{ day: isoDay(start), value: 100 }]
      : [
          { day: isoDay(start), value: 0 },
          { day: isoDay(deadline), value: 100 },
        ]

  // День, у який рівномірний план досягає нинішньої готовності, порівнюється із сьогоднішнім.
  let lagDays = Math.round(elapsed - (Math.max(0, span) * progress) / 100)
  if (progress >= 100) lagDays = Math.min(0, lagDays)

  const pagesLeft = Math.max(0, input.targetPages - input.totalChars / CHARS_PER_PAGE)
  const pagesPerDay = daysLeft < 0 ? null : round1(pagesLeft / Math.max(1, daysLeft))

  return {
    ...base,
    deadline: isoDay(deadline),
    planned,
    expected: round1(expected),
    lagDays,
    daysLeft,
    pagesPerDay,
  }
}
