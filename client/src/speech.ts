/*
 * Оцінка тривалості доповіді. Те саме правило діє на сервері (server/src/lib/defense.ts):
 * тут воно потрібне, щоб час оновлювався одразу під час набору тексту.
 */

/** Кількість слів: рахуються лише фрагменти з літерами або цифрами. */
export function countWords(text: string): number {
  return text.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length
}

/** Скільки секунд триватиме читання тексту вголос за заданого темпу. */
export function speechSeconds(text: string, wordsPerMinute: number): number {
  return Math.round((countWords(text) / wordsPerMinute) * 60)
}

/** «6 хв 20 с», «45 с», «7 хв». */
export function formatDuration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds))
  const minutes = Math.floor(whole / 60)
  const rest = whole % 60
  if (minutes === 0) return `${rest} с`
  return rest === 0 ? `${minutes} хв` : `${minutes} хв ${rest} с`
}

/** Показ таймера: «06:20». */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}
