import { addDays, diffDays } from './days'

/** Частина роботи, яку треба запланувати: листок структури разом із видом розділу верхнього рівня. */
export interface PlanLeaf {
  id: string
  kind: string
  /** Вид розділу верхнього рівня, до якого належить листок: підрозділ додатка має групу APPENDIX. */
  group: string
  /** Назва з номером: «1.1 Вхідні дані», «Вступ». */
  label: string
  weight: number
  completed: boolean
}

/** Крок календарного плану до розрахунку дат. */
export interface PlanStep {
  title: string
  sectionId: string | null
  /** Частка часу: кроки отримують дні пропорційно до ваги. */
  weight: number
}

/**
 * Рекомендований порядок роботи. Спершу основні розділи, потім те, що спирається на готовий текст:
 * висновки, вступ, перелік скорочень, анотації. Студент може змінити порядок перетягуванням.
 */
const WRITING_ORDER = [
  'CHAPTER',
  'APPENDIX',
  'REPO_LINK',
  'CONCLUSION',
  'INTRO',
  'GLOSSARY',
  'SOURCES',
  'ABSTRACT',
  'ABSTRACT_EN',
  'TITLE_PAGE',
]

/** Завершальні кроки, які не привʼязані до розділів. Ваги — у тих самих одиницях, що й ваги розділів. */
const CLOSING_STEPS: PlanStep[] = [
  { title: 'Перевірити оформлення та експортувати документ', sectionId: null, weight: 6 },
  { title: 'Підготувати презентацію й текст доповіді', sectionId: null, weight: 10 },
  { title: 'Відрепетирувати доповідь із таймером', sectionId: null, weight: 4 },
]

/** Місце частини роботи в рекомендованому порядку написання: менше число — раніше. */
export function writingRank(group: string): number {
  const index = WRITING_ORDER.indexOf(group)
  return index === -1 ? WRITING_ORDER.length : index
}

function stepTitle(leaf: PlanLeaf): string {
  if (leaf.kind === 'TITLE_PAGE') return 'Заповнити титульну сторінку'
  if (leaf.kind === 'SOURCES') return 'Звірити список використаних джерел'
  return `Написати: ${leaf.label}`
}

/**
 * Складає кроки плану з незавершених частин роботи в рекомендованому порядку.
 * Зміст пропускається: він формується автоматично.
 */
export function buildPlan(leaves: PlanLeaf[]): PlanStep[] {
  const steps = leaves
    .filter((leaf) => !leaf.completed && leaf.kind !== 'CONTENTS')
    .map((leaf, index) => ({ leaf, index }))
    // Усередині групи зберігається порядок зі структури.
    .sort((a, b) => writingRank(a.leaf.group) - writingRank(b.leaf.group) || a.index - b.index)
    .map(({ leaf }) => ({ title: stepTitle(leaf), sectionId: leaf.id, weight: leaf.weight }))
  return [...steps, ...CLOSING_STEPS]
}

/**
 * Розподіляє дні від start до deadline між кроками пропорційно до їхніх ваг
 * і повертає термін кожного кроку. Терміни не спадають, останній збігається з deadline.
 * Крок із нульовою вагою отримує мінімальну частку, щоб не злитися з попереднім.
 */
export function schedule(weights: number[], start: Date, deadline: Date): Date[] {
  const days = Math.max(0, diffDays(start, deadline))
  const shares = weights.map((weight) => Math.max(1, weight))
  const total = shares.reduce((sum, share) => sum + share, 0)
  let passed = 0
  return shares.map((share) => {
    passed += share
    return addDays(start, Math.ceil((days * passed) / total))
  })
}
