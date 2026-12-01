import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { CalendarClock, GripVertical, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Pace, Task } from '../api'
import { PaceChart } from '../components/PaceChart'
import { ProjectError, ProjectSkeleton } from '../components/ProjectState'
import { buttonClass, iconButtonClass, inputClass } from '../components/styles'
import { Badge, Button, Card, ConfirmDialog, ErrorText, Skeleton } from '../components/ui'
import { decimal, formatDate, plural, todayIso } from '../format'
import { useInsights, useProject, useTaskMutations, useTasks } from '../queries'

const SCREEN_READER_INSTRUCTIONS = {
  draggable:
    'Щоб перемістити крок, натисніть пробіл, пересуньте його стрілками вгору чи вниз і натисніть пробіл ще раз. Клавіша Esc скасовує переміщення.',
}

/** Сторінка, на якій виконують крок плану: редактор розділу, література або експорт. */
function taskHref(projectId: string, task: Task): string | null {
  if (!task.section) return null
  if (task.section.kind === 'SOURCES') return `/projects/${projectId}/sources`
  if (task.section.kind === 'TITLE_PAGE') return `/projects/${projectId}/export`
  return `/projects/${projectId}/editor/${task.section.id}`
}

function paceStatus(pace: Pace): { label: string; tone: 'muted' | 'warning' | 'success' } {
  if (pace.lagDays === null) return { label: 'термін не задано', tone: 'muted' }
  const days = Math.abs(pace.lagDays)
  const word = plural(days, 'день', 'дні', 'днів')
  if (pace.lagDays > 0) return { label: `відставання: ${days} ${word}`, tone: 'warning' }
  if (pace.lagDays < 0) return { label: `випередження: ${days} ${word}`, tone: 'success' }
  return { label: 'за графіком', tone: 'success' }
}

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="rounded-xl bg-sunken px-4 py-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-xl font-extrabold">{value}</dd>
      {note && <dd className="text-xs text-muted">{note}</dd>}
    </div>
  )
}

function PaceCard({ pace, progress }: { pace: Pace; progress: number }) {
  const status = paceStatus(pace)
  let left = '—'
  if (pace.daysLeft !== null) {
    left = pace.daysLeft < 0 ? 'минув' : `${pace.daysLeft} ${plural(pace.daysLeft, 'день', 'дні', 'днів')}`
  }
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Темп роботи</h2>
          <p className="mt-0.5 max-w-xl text-sm text-muted">
            Готовність порівнюється з рівномірним рухом від дня створення роботи до терміну здачі.
          </p>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        <Stat
          label="Готовність"
          value={`${progress} %`}
          note={pace.expected === null ? undefined : `за планом на сьогодні ${decimal(pace.expected, 0)} %`}
        />
        <Stat label="До терміну" value={left} note={pace.deadline ? formatDate(pace.deadline) : 'термін не задано'} />
        <Stat
          label="Потрібний темп"
          value={pace.pagesPerDay === null ? '—' : `≈ ${decimal(pace.pagesPerDay)} стор.`}
          note={pace.pagesPerDay === null ? undefined : 'на день до цільового обсягу'}
        />
      </dl>
      <div className="mt-5">
        <PaceChart pace={pace} />
      </div>
    </Card>
  )
}

function DueDate({ task, today }: { task: Task; today: string }) {
  if (!task.dueDate) return null
  const overdue = !task.done && task.dueDate < today
  return (
    <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-muted">
      {overdue && <Badge tone="danger">прострочено</Badge>}
      {!overdue && !task.done && task.dueDate === today && <Badge tone="warning">сьогодні</Badge>}
      <span>до {formatDate(task.dueDate)}</span>
    </span>
  )
}

function TaskTitle({ task, href }: { task: Task; href: string | null }) {
  const className = `min-w-0 flex-1 text-sm font-medium ${task.done ? 'text-muted line-through' : ''}`
  if (!href) return <span className={className}>{task.title}</span>
  return (
    <Link to={href} className={`${className} transition-colors hover:text-accent`}>
      {task.title}
    </Link>
  )
}

interface RowActions {
  projectId: string
  today: string
  onToggle: (task: Task) => void
  onDelete: (task: Task) => void
}

function PlanRow({ task, actions }: { task: Task; actions: RowActions }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    attributes: { roleDescription: 'крок плану, який можна перемістити' },
  })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`group flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-1 py-1.5 transition-colors hover:bg-sunken ${
        isDragging ? 'relative z-10 bg-surface shadow-card' : ''
      }`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Перемістити: ${task.title}`}
        className="grid h-7 w-6 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted transition-colors hover:text-fg active:cursor-grabbing"
      >
        <GripVertical size={15} aria-hidden="true" />
      </button>
      <input
        type="checkbox"
        aria-label={`Виконано: ${task.title}`}
        className="size-4 shrink-0 accent-accent"
        checked={task.done}
        onChange={() => actions.onToggle(task)}
      />
      <TaskTitle task={task} href={taskHref(actions.projectId, task)} />
      <DueDate task={task} today={actions.today} />
      <button
        type="button"
        onClick={() => actions.onDelete(task)}
        aria-label={`Видалити крок: ${task.title}`}
        title="Видалити крок"
        className="grid size-7 shrink-0 place-items-center rounded-md text-muted opacity-0 transition-opacity hover:text-fg focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100"
      >
        <Trash2 size={14} aria-hidden="true" />
      </button>
    </li>
  )
}

function PlanList({ steps, actions, onReorder }: { steps: Task[]; actions: RowActions; onReorder: (ids: string[]) => void }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const titleOf = (id: string | number) => steps.find((step) => step.id === id)?.title ?? ''
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Взято: «${titleOf(active.id)}».`,
    onDragOver: ({ active, over }) =>
      over ? `«${titleOf(active.id)}» тепер на місці «${titleOf(over.id)}».` : undefined,
    onDragEnd: ({ active, over }) =>
      over ? `«${titleOf(active.id)}» переміщено. Терміни кроків перераховано.` : 'Переміщення скасовано.',
    onDragCancel: () => 'Переміщення скасовано.',
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const ids = steps.map((step) => step.id)
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{ announcements, screenReaderInstructions: SCREEN_READER_INSTRUCTIONS }}
    >
      <SortableContext items={steps.map((step) => step.id)} strategy={verticalListSortingStrategy}>
        <ol>
          {steps.map((step) => (
            <PlanRow key={step.id} task={step} actions={actions} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}

function OwnTaskRow({
  task,
  actions,
  onDate,
}: {
  task: Task
  actions: RowActions
  onDate: (task: Task, dueDate: string) => void
}) {
  const overdue = !task.done && task.dueDate !== null && task.dueDate < actions.today
  return (
    <li className="group flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-1.5 transition-colors hover:bg-sunken">
      <input
        type="checkbox"
        aria-label={`Виконано: ${task.title}`}
        className="size-4 shrink-0 accent-accent"
        checked={task.done}
        onChange={() => actions.onToggle(task)}
      />
      <TaskTitle task={task} href={null} />
      {overdue && <Badge tone="danger">прострочено</Badge>}
      <input
        type="date"
        aria-label={`Термін: ${task.title}`}
        value={task.dueDate ?? ''}
        onChange={(event) => onDate(task, event.target.value)}
        className="h-8 shrink-0 rounded-lg border bg-surface px-2 text-xs text-fg"
      />
      <button
        type="button"
        onClick={() => actions.onDelete(task)}
        aria-label={`Видалити завдання: ${task.title}`}
        title="Видалити завдання"
        className={iconButtonClass}
      >
        <Trash2 size={15} aria-hidden="true" />
      </button>
    </li>
  )
}

export function TasksPage() {
  const { id } = useParams()
  const project = useProject(id)
  const tasks = useTasks(id)
  const insights = useInsights(id)
  const { add, update, remove, generate, replan, reorder } = useTaskMutations(id)
  const [confirmPlan, setConfirmPlan] = useState(false)
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState('')

  if (project.isPending || tasks.isPending) return <ProjectSkeleton />
  if (project.isError) return <ProjectError error={project.error} onRetry={() => project.refetch()} />
  if (tasks.isError) return <ProjectError error={tasks.error} onRetry={() => tasks.refetch()} />

  const data = project.data
  const today = todayIso()
  const steps = tasks.data.filter((task) => task.planned)
  const own = tasks.data.filter((task) => !task.planned)
  const stepsDone = steps.filter((step) => step.done).length
  const deadlinePassed = data.deadline !== null && data.deadline.slice(0, 10) < today
  const canPlan = data.deadline !== null && !deadlinePassed

  const actions: RowActions = {
    projectId: data.id,
    today,
    onToggle: (task) => update.mutate({ id: task.id, done: !task.done }),
    onDelete: (task) => remove.mutate(task.id),
  }
  const planError = generate.error ?? replan.error ?? reorder.error
  const listError = update.error ?? remove.error

  function onAdd(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    add.mutate(
      { title, dueDate },
      {
        onSuccess: () => {
          setTitle('')
          setDueDate('')
        },
      },
    )
  }

  return (
    <>
      <h1 className="text-2xl font-extrabold md:text-3xl">План і темп</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Календарний план ділить час до терміну між частинами роботи, а графік показує, чи встигаєте ви за рівномірним
        темпом.
      </p>

      <div className="mt-6">
        {insights.isPending && <Skeleton className="h-96 rounded-2xl" />}
        {insights.isError && <ProjectError error={insights.error} onRetry={() => insights.refetch()} />}
        {insights.data && <PaceCard pace={insights.data.pace} progress={data.progress} />}
      </div>

      <section aria-labelledby="plan-heading" className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="plan-heading" className="text-lg font-bold">
              Календарний план
            </h2>
            {steps.length > 0 && (
              <p className="text-sm text-muted">
                Виконано {stepsDone} з {steps.length} {plural(steps.length, 'кроку', 'кроків', 'кроків')}. Порядок можна
                змінити перетягуванням: терміни перерахуються.
              </p>
            )}
          </div>
          {steps.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" disabled={!canPlan || replan.isPending} onClick={() => replan.mutate()}>
                <CalendarClock size={15} aria-hidden="true" />
                Перепланувати від сьогодні
              </Button>
              <Button variant="secondary" size="sm" disabled={!canPlan} onClick={() => setConfirmPlan(true)}>
                <RefreshCw size={15} aria-hidden="true" />
                Скласти заново
              </Button>
            </div>
          )}
        </div>
        <div className="mt-2">
          <ErrorText error={planError} />
        </div>

        {steps.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-dashed px-6 py-10 text-center">
            <h3 className="font-bold">Плану ще немає</h3>
            {canPlan ? (
              <>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted">
                  Застосунок візьме всі незавершені частини роботи, поставить їх у рекомендованому порядку й розподілить
                  дні до терміну пропорційно до ваг.
                </p>
                <Button className="mt-4" disabled={generate.isPending} onClick={() => generate.mutate()}>
                  <CalendarClock size={16} aria-hidden="true" />
                  Скласти план до {formatDate(data.deadline!)}
                </Button>
              </>
            ) : (
              <>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted">
                  {deadlinePassed
                    ? 'Термін здачі вже минув. Оновіть його в параметрах роботи, і план можна буде скласти.'
                    : 'Щоб скласти план, спершу вкажіть термін здачі роботи.'}
                </p>
                <Link to={`/projects/${data.id}?edit=1`} className={buttonClass('primary', 'md', 'mt-4')}>
                  {deadlinePassed ? 'Змінити термін' : 'Вказати термін'}
                </Link>
              </>
            )}
          </div>
        ) : (
          <Card className="mt-3 p-2 sm:p-3">
            <PlanList steps={steps} actions={actions} onReorder={reorder.mutate} />
          </Card>
        )}
      </section>

      <section aria-labelledby="own-heading" className="mt-8">
        <h2 id="own-heading" className="text-lg font-bold">
          Власні завдання
        </h2>
        <p className="text-sm text-muted">Усе, чого немає в плані: зустріч із керівником, друк, підписи.</p>
        <Card className="mt-3 p-2 sm:p-3">
          <form onSubmit={onAdd} className="flex flex-wrap gap-2 p-1">
            <label className="min-w-0 flex-1 basis-56">
              <span className="sr-only">Нове завдання</span>
              <input
                value={title}
                maxLength={200}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Наприклад: показати керівникові перший розділ"
                className={inputClass}
              />
            </label>
            <label>
              <span className="sr-only">Термін завдання</span>
              <input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                className={`${inputClass} w-auto`}
              />
            </label>
            <Button type="submit" disabled={add.isPending || !title.trim()}>
              <Plus size={16} aria-hidden="true" />
              Додати
            </Button>
          </form>
          <div className="px-1">
            <ErrorText error={add.error ?? listError} />
          </div>
          {own.length === 0 ? (
            <p className="px-2 py-4 text-sm text-muted">Власних завдань поки немає.</p>
          ) : (
            <ul className="mt-1">
              {own.map((task) => (
                <OwnTaskRow
                  key={task.id}
                  task={task}
                  actions={actions}
                  onDate={(item, value) => update.mutate({ id: item.id, dueDate: value })}
                />
              ))}
            </ul>
          )}
        </Card>
      </section>

      <ConfirmDialog
        open={confirmPlan}
        title="Скласти план заново?"
        text="Кроки плану буде створено наново за нинішньою структурою роботи, у рекомендованому порядку. Позначки виконання збережуться, бо вони належать розділам. Власні завдання не зміняться."
        confirmLabel="Скласти заново"
        pending={generate.isPending}
        onConfirm={() => {
          generate.mutate()
          setConfirmPlan(false)
        }}
        onClose={() => setConfirmPlan(false)}
      />
    </>
  )
}
