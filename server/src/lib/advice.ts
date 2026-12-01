import { diffDays, formatDay } from './days'
import { CHARS_PER_PAGE, NO_TEXT_KINDS } from './outline'
import { writingRank } from './plan'

/** Порада «що робити далі». */
export interface Advice {
  /** Код правила, яке спрацювало. */
  code: string
  tone: 'danger' | 'warning' | 'accent'
  title: string
  text: string
  /** Куди перейти, щоб виконати пораду: адреса відносно сторінки роботи. */
  link: string
  linkLabel: string
}

export interface AdviceLeaf {
  id: string
  kind: string
  /** Вид розділу верхнього рівня, до якого належить листок. */
  group: string
  /** Назва з номером: «1.1 Вхідні дані», «Вступ». */
  label: string
  completed: boolean
  charCount: number
  targetChars: number
}

export interface AdviceTask {
  title: string
  dueDate: Date | null
  done: boolean
  planned: boolean
  sectionId: string | null
  sectionKind: string | null
}

/** Знімок стану роботи, за яким правила обирають поради. */
export interface AdviceInput {
  today: Date
  deadline: Date | null
  /** Готовність роботи у відсотках. */
  progress: number
  /** Листки структури в порядку читання. */
  leaves: AdviceLeaf[]
  sources: { total: number; uncited: number }
  /** Завдання в порядку плану. */
  tasks: AdviceTask[]
  lagDays: number | null
  pagesPerDay: number | null
}

type Rule = (state: AdviceInput) => Advice | null

/** Форма слова для числа: 1 день, 2 дні, 5 днів. */
export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

const pages = (chars: number) => (chars / CHARS_PER_PAGE).toFixed(1).replace('.', ',')
const decimal = (value: number) => String(value).replace('.', ',')

function volume(leaf: AdviceLeaf): string {
  if (leaf.targetChars === 0) return ''
  return `Написано ≈ ${pages(leaf.charCount)} з ${pages(leaf.targetChars)} стор.`
}

/** Сторінка, на якій виконують завдання: редактор розділу, література, експорт або список завдань. */
function taskLink(task: AdviceTask): { link: string; linkLabel: string } {
  if (!task.sectionId) return { link: 'tasks', linkLabel: 'Відкрити план' }
  if (task.sectionKind === 'SOURCES') return { link: 'sources', linkLabel: 'Відкрити літературу' }
  if (task.sectionKind === 'TITLE_PAGE') return { link: 'export', linkLabel: 'Відкрити експорт' }
  return { link: `editor/${task.sectionId}`, linkLabel: 'Відкрити розділ' }
}

const isOverdue = (task: AdviceTask, today: Date) =>
  !task.done && task.dueDate !== null && diffDays(task.dueDate, today) > 0

const deadlinePassed: Rule = ({ deadline, today, progress }) => {
  if (!deadline || diffDays(today, deadline) >= 0 || progress >= 100) return null
  return {
    code: 'deadline-passed',
    tone: 'danger',
    title: 'Термін здачі минув',
    text: `Робота готова на ${progress} %. Узгодьте з керівником новий термін і оновіть його в параметрах роботи.`,
    link: '?edit=1',
    linkLabel: 'Змінити термін',
  }
}

const deadlineMissing: Rule = ({ deadline }) => {
  if (deadline) return null
  return {
    code: 'deadline-missing',
    tone: 'warning',
    title: 'Вкажіть термін здачі роботи',
    text: 'Без терміну неможливо скласти календарний план і показати, чи встигаєте ви за графіком.',
    link: '?edit=1',
    linkLabel: 'Вказати термін',
  }
}

const textComplete: Rule = ({ leaves }) => {
  const required = leaves.filter((leaf) => leaf.kind !== 'CONTENTS')
  if (required.length === 0 || required.some((leaf) => !leaf.completed)) return null
  return {
    code: 'text-complete',
    tone: 'accent',
    title: 'Усі частини завершено: перевірте оформлення',
    text: 'Автоматична перевірка знайде порожні підписи, посилання без джерел та інші відхилення від вимог.',
    link: 'review',
    linkLabel: 'Перевірити роботу',
  }
}

const readyToComplete: Rule = ({ leaves }) => {
  const leaf = leaves.find((item) => !item.completed && item.targetChars > 0 && item.charCount >= item.targetChars)
  if (!leaf) return null
  return {
    code: 'ready-to-complete',
    tone: 'accent',
    title: `Позначте завершеним: ${leaf.label}`,
    text: 'Розділ набрав цільовий обсяг. Перечитайте текст і поставте позначку «Розділ завершено».',
    link: `editor/${leaf.id}`,
    linkLabel: 'Відкрити розділ',
  }
}

const overdueTask: Rule = ({ tasks, today }) => {
  const overdue = tasks
    .filter((task) => isOverdue(task, today))
    .sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime())
  if (overdue.length === 0) return null
  const [oldest, ...rest] = overdue
  const others =
    rest.length > 0
      ? ` Прострочено ще ${rest.length} ${plural(rest.length, 'крок', 'кроки', 'кроків')}: можна перепланувати роботу від сьогодні.`
      : ''
  return {
    code: 'task-overdue',
    tone: 'danger',
    title: `Прострочено: ${oldest.title}`,
    text: `Термін цього кроку був ${formatDay(oldest.dueDate!)}.${others}`,
    ...taskLink(oldest),
  }
}

const planMissing: Rule = ({ deadline, today, tasks, progress }) => {
  if (!deadline || diffDays(today, deadline) < 0 || progress >= 100) return null
  if (tasks.some((task) => task.planned)) return null
  return {
    code: 'plan-missing',
    tone: 'accent',
    title: 'Складіть календарний план',
    text: 'Застосунок розподілить час до терміну між частинами роботи пропорційно до їхньої ваги.',
    link: 'tasks',
    linkLabel: 'Скласти план',
  }
}

const nextPlanStep: Rule = ({ tasks, today, leaves }) => {
  const task = tasks.find((item) => item.planned && !item.done && !isOverdue(item, today))
  if (!task) return null
  const leaf = leaves.find((item) => item.id === task.sectionId)
  const due = task.dueDate ? ` Термін за планом — ${formatDay(task.dueDate)}.` : ''
  return {
    code: 'next-plan-step',
    tone: 'accent',
    title: task.title,
    text: `Наступний крок календарного плану.${due}${leaf && volume(leaf) ? ` ${volume(leaf)}` : ''}`,
    ...taskLink(task),
  }
}

const continueWriting: Rule = ({ tasks, leaves }) => {
  if (tasks.some((task) => task.planned && !task.done)) return null
  // Без плану радимо той самий порядок, у якому його склав би застосунок: спершу основні розділи.
  const [leaf] = leaves
    .filter((item) => !item.completed && !NO_TEXT_KINDS.includes(item.kind))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => writingRank(a.item.group) - writingRank(b.item.group) || a.index - b.index)
    .map(({ item }) => item)
  if (!leaf) return null
  return {
    code: 'continue-writing',
    tone: 'accent',
    title: `Пишіть далі: ${leaf.label}`,
    text: volume(leaf) || 'Це перша незавершена частина роботи.',
    link: `editor/${leaf.id}`,
    linkLabel: 'Відкрити розділ',
  }
}

const sourcesMissing: Rule = ({ sources }) => {
  if (sources.total > 0) return null
  return {
    code: 'sources-missing',
    tone: 'accent',
    title: 'Додайте перші джерела',
    text: 'Знайдіть публікації за темою в базі Crossref або додайте книги вручну: на них спиратиметься теоретична частина.',
    link: 'sources',
    linkLabel: 'Відкрити літературу',
  }
}

const planBeyondDeadline: Rule = ({ tasks, deadline }) => {
  if (!deadline) return null
  const late = tasks.filter(
    (task) => task.planned && !task.done && task.dueDate !== null && diffDays(deadline, task.dueDate) > 0,
  )
  if (late.length === 0) return null
  return {
    code: 'plan-beyond-deadline',
    tone: 'warning',
    title: 'План виходить за термін здачі',
    text: `${late.length} ${plural(late.length, 'крок', 'кроки', 'кроків')} плану ${plural(late.length, 'припадає', 'припадають', 'припадають')} на дні після терміну. Переплануйте роботу від сьогодні.`,
    link: 'tasks',
    linkLabel: 'Відкрити план',
  }
}

const behindPace: Rule = ({ lagDays, pagesPerDay, progress }) => {
  if (lagDays === null || lagDays < 2 || progress >= 100) return null
  const pace =
    pagesPerDay !== null && pagesPerDay > 0
      ? ` Щоб набрати цільовий обсяг до терміну, потрібно писати близько ${decimal(pagesPerDay)} стор. на день.`
      : ''
  return {
    code: 'behind-pace',
    tone: 'warning',
    title: `Відставання від рівномірного темпу: ${lagDays} ${plural(lagDays, 'день', 'дні', 'днів')}`,
    text: `Готовність роботи нижча, ніж мала б бути на сьогодні.${pace}`,
    link: 'tasks',
    linkLabel: 'Подивитися темп',
  }
}

const sourcesUncited: Rule = ({ sources, progress }) => {
  if (sources.uncited === 0 || progress < 50) return null
  return {
    code: 'sources-uncited',
    tone: 'warning',
    title: `${sources.uncited} ${plural(sources.uncited, 'джерело', 'джерела', 'джерел')} без посилань у тексті`,
    text: 'До списку використаних джерел мають входити лише ті, на які є посилання в тексті роботи.',
    link: 'sources',
    linkLabel: 'Відкрити літературу',
  }
}

/** Правила в порядку важливості: перша порада списку — головний «наступний крок». */
const RULES: Rule[] = [
  deadlinePassed,
  deadlineMissing,
  textComplete,
  readyToComplete,
  overdueTask,
  planMissing,
  nextPlanStep,
  continueWriting,
  sourcesMissing,
  planBeyondDeadline,
  behindPace,
  sourcesUncited,
]

/**
 * Рушій правил «наступний крок». Кожне правило дивиться на знімок стану роботи
 * й повертає пораду або null; результат — поради в порядку важливості.
 */
export function buildAdvice(state: AdviceInput): Advice[] {
  return RULES.flatMap((rule) => rule(state) ?? [])
}
