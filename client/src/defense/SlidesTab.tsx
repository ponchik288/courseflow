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
import { GripVertical, LayoutTemplate, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import type { Defense, DefenseSlide } from '../api'
import { iconButtonClass, inputClass } from '../components/styles'
import { Button, Card, ConfirmDialog, ErrorText } from '../components/ui'
import { plural } from '../format'
import type { useDefenseMutations } from '../queries'
import { countWords, formatDuration, speechSeconds } from '../speech'

type Mutations = ReturnType<typeof useDefenseMutations>

const SCREEN_READER_INSTRUCTIONS = {
  draggable:
    'Щоб перемістити слайд, натисніть пробіл, пересуньте його стрілками вгору чи вниз і натисніть пробіл ще раз. Клавіша Esc скасовує переміщення.',
}

/** Скільки триває доповідь і чи вкладається вона у відведений час. */
function TimeBudget({
  seconds,
  words,
  slides,
  defense,
  onLimit,
}: {
  seconds: number
  words: number
  slides: number
  defense: Defense
  onLimit: (minutes: number) => void
}) {
  const limit = defense.minutes * 60
  const over = seconds - limit
  let verdict = 'Тексту доповіді ще немає.'
  if (seconds > 0) {
    verdict =
      over > 0
        ? `На ${formatDuration(over)} довше, ніж відведено: скоротіть текст.`
        : `Вкладається в ліміт, запас ${formatDuration(-over)}.`
  }
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-muted">Тривалість доповіді</h2>
          <p className="mt-0.5 text-2xl font-extrabold">≈ {formatDuration(seconds)}</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted">Відведено, хв</span>
          <input
            key={defense.minutes}
            type="number"
            min={1}
            max={60}
            defaultValue={defense.minutes}
            onBlur={(event) => {
              const value = Number(event.target.value)
              if (Number.isInteger(value) && value >= 1 && value <= 60 && value !== defense.minutes) onLimit(value)
              else event.target.value = String(defense.minutes)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
            className="h-9 w-16 rounded-lg border bg-surface px-2 text-right text-sm font-semibold tabular-nums"
          />
        </label>
      </div>
      <div
        role="progressbar"
        aria-label="Частка відведеного часу, яку займає доповідь"
        aria-valuenow={Math.min(100, Math.round((seconds / limit) * 100))}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-3 h-2 overflow-hidden rounded-full bg-sunken"
      >
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${over > 0 ? 'bg-danger' : 'bg-accent'}`}
          style={{ width: `${Math.min(100, (seconds / limit) * 100)}%` }}
        />
      </div>
      <p className={`mt-2 text-sm ${over > 0 ? 'font-semibold text-danger' : 'text-muted'}`}>{verdict}</p>
      <p className="mt-1 text-xs text-muted">
        {slides} {plural(slides, 'слайд', 'слайди', 'слайдів')} · {words} {plural(words, 'слово', 'слова', 'слів')} · темп{' '}
        {defense.wordsPerMinute} слів на хвилину
      </p>
    </Card>
  )
}

function SlideCard({
  slide,
  index,
  speech,
  wordsPerMinute,
  onSpeech,
  mutations,
}: {
  slide: DefenseSlide
  index: number
  /** Текст доповіді з урахуванням ще не збережених змін. */
  speech: string
  wordsPerMinute: number
  onSpeech: (text: string) => void
  mutations: Mutations
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: slide.id,
    attributes: { roleDescription: 'слайд, який можна перемістити' },
  })
  const save = (field: 'title' | 'content' | 'speech', value: string) => {
    if (value !== slide[field]) mutations.updateSlide.mutate({ id: slide.id, [field]: value })
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`rounded-2xl border bg-surface p-4 shadow-card ${isDragging ? 'relative z-10' : ''}`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Перемістити слайд ${index + 1}: ${slide.title}`}
          className="grid h-8 w-6 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted transition-colors hover:text-fg active:cursor-grabbing"
        >
          <GripVertical size={16} aria-hidden="true" />
        </button>
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-bold tabular-nums text-accent">
          {index + 1}
        </span>
        <input
          key={slide.title}
          defaultValue={slide.title}
          maxLength={200}
          aria-label={`Назва слайда ${index + 1}`}
          onBlur={(event) => {
            const title = event.target.value.trim()
            if (title) save('title', title)
            else event.target.value = slide.title
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
          className="h-9 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-base font-bold transition-colors hover:border-border focus:border-accent focus:bg-surface focus:outline-none"
        />
        <span className="shrink-0 text-xs tabular-nums text-muted">≈ {formatDuration(speechSeconds(speech, wordsPerMinute))}</span>
        <button
          type="button"
          onClick={() => mutations.removeSlide.mutate(slide.id)}
          aria-label={`Видалити слайд ${index + 1}: ${slide.title}`}
          title="Видалити слайд"
          className={iconButtonClass}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted">На слайді</span>
          <textarea
            key={slide.content}
            rows={5}
            maxLength={5000}
            defaultValue={slide.content}
            onBlur={(event) => save('content', event.target.value)}
            placeholder="Тези, рисунок або таблиця, які побачить комісія"
            className={`mt-1.5 resize-y ${inputClass}`}
          />
        </label>
        <label className="block">
          <span className="flex justify-between text-xs font-semibold uppercase tracking-wider text-muted">
            Що сказати
            <span className="font-medium normal-case tracking-normal">
              {countWords(speech)} {plural(countWords(speech), 'слово', 'слова', 'слів')}
            </span>
          </span>
          <textarea
            rows={5}
            maxLength={10_000}
            value={speech}
            onChange={(event) => onSpeech(event.target.value)}
            onBlur={(event) => save('speech', event.target.value)}
            placeholder="Текст доповіді, поки цей слайд на екрані"
            className={`mt-1.5 resize-y ${inputClass}`}
          />
        </label>
      </div>
    </li>
  )
}

/** План слайдів із текстом доповіді: тривалість перераховується під час набору. */
export function SlidesTab({ defense, mutations }: { defense: Defense; mutations: Mutations }) {
  /** Тексти доповіді, які ще редагуються: потрібні, щоб час оновлювався до збереження. */
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [newTitle, setNewTitle] = useState('')
  const [confirmReplace, setConfirmReplace] = useState(false)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const { slides } = defense
  const speechOf = (slide: DefenseSlide) => drafts[slide.id] ?? slide.speech
  const words = slides.reduce((sum, slide) => sum + countWords(speechOf(slide)), 0)
  const seconds = slides.reduce((sum, slide) => sum + speechSeconds(speechOf(slide), defense.wordsPerMinute), 0)
  const error =
    mutations.createSlides.error ??
    mutations.addSlide.error ??
    mutations.updateSlide.error ??
    mutations.removeSlide.error ??
    mutations.reorderSlides.error ??
    mutations.setMinutes.error

  const titleOf = (id: string | number) => slides.find((slide) => slide.id === id)?.title ?? ''
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Взято слайд «${titleOf(active.id)}».`,
    onDragOver: ({ active, over }) =>
      over ? `Слайд «${titleOf(active.id)}» тепер на місці слайда «${titleOf(over.id)}».` : undefined,
    onDragEnd: ({ active, over }) => (over ? `Слайд «${titleOf(active.id)}» переміщено.` : 'Переміщення скасовано.'),
    onDragCancel: () => 'Переміщення скасовано.',
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const ids = slides.map((slide) => slide.id)
    mutations.reorderSlides.mutate(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
  }

  function onAdd(event: FormEvent) {
    event.preventDefault()
    if (!newTitle.trim()) return
    mutations.addSlide.mutate(newTitle, { onSuccess: () => setNewTitle('') })
  }

  if (slides.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed px-6 py-10 text-center">
        <h2 className="font-bold">Плану слайдів ще немає</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">
          Застосунок створить 12 слайдів за логікою роботи: проблема, мета, аналоги, технології, архітектура, реалізація,
          тестування, висновки. До кожного є підказка, що показати.
        </p>
        <Button className="mt-4" disabled={mutations.createSlides.isPending} onClick={() => mutations.createSlides.mutate(false)}>
          <LayoutTemplate size={16} aria-hidden="true" />
          Створити план із 12 слайдів
        </Button>
        <div className="mt-3">
          <ErrorText error={error} />
        </div>
      </div>
    )
  }

  return (
    <>
      <TimeBudget
        seconds={seconds}
        words={words}
        slides={slides.length}
        defense={defense}
        onLimit={(minutes) => mutations.setMinutes.mutate(minutes)}
      />
      <div className="mt-2">
        <ErrorText error={error} />
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={{ announcements, screenReaderInstructions: SCREEN_READER_INSTRUCTIONS }}
      >
        <SortableContext items={slides.map((slide) => slide.id)} strategy={verticalListSortingStrategy}>
          <ol className="mt-4 space-y-3">
            {slides.map((slide, index) => (
              <SlideCard
                key={slide.id}
                slide={slide}
                index={index}
                speech={speechOf(slide)}
                wordsPerMinute={defense.wordsPerMinute}
                onSpeech={(text) => setDrafts((current) => ({ ...current, [slide.id]: text }))}
                mutations={mutations}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <form onSubmit={onAdd} className="flex min-w-0 flex-1 basis-72 gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Назва нового слайда</span>
            <input
              value={newTitle}
              maxLength={200}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder="Назва нового слайда"
              className={inputClass}
            />
          </label>
          <Button type="submit" variant="secondary" disabled={mutations.addSlide.isPending || !newTitle.trim()}>
            <Plus size={16} aria-hidden="true" />
            Додати слайд
          </Button>
        </form>
        <Button variant="ghost" size="sm" onClick={() => setConfirmReplace(true)}>
          Створити план заново
        </Button>
      </div>

      <ConfirmDialog
        open={confirmReplace}
        title="Створити план слайдів заново?"
        text="Усі нинішні слайди разом із текстом доповіді буде видалено й замінено шаблоном із 12 слайдів."
        confirmLabel="Замінити слайди"
        pending={mutations.createSlides.isPending}
        onConfirm={() => {
          mutations.createSlides.mutate(true, { onSuccess: () => setDrafts({}) })
          setConfirmReplace(false)
        }}
        onClose={() => setConfirmReplace(false)}
      />
    </>
  )
}
