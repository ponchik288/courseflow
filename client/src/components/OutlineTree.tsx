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
import { GripVertical, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { OutlineNode } from '../api'
import { isAutoSection, sectionLabel } from '../format'
import type { NewSection } from '../queries'
import {
  flattenOutline,
  formatVolume,
  hasText,
  isFrontPart,
  isManaged,
  MAX_DEPTH,
  nodeChars,
  nodeWeight,
} from '../sections'
import { inputClass } from './styles'

interface Props {
  projectId: string
  outline: OutlineNode[]
  /** Розділ, позначка «завершено» якого ще зберігається: для нього показуємо вже новий стан. */
  pendingToggleId: string | undefined
  onToggle: (node: OutlineNode) => void
  onCreate: (section: NewSection) => void
  onRename: (id: string, title: string) => void
  onDelete: (node: OutlineNode) => void
  onReorder: (ids: string[]) => void
  /** Режим налаштування ваг: замість готовності рядки показують поля для ваги. */
  editWeights: boolean
  onWeight: (id: string, weight: number) => void
}

type Adding = Pick<NewSection, 'kind' | 'parentId'>

/** Усе, що потрібно рядкам дерева: дії над розділами та стан рядків введення. */
interface Context extends Omit<Props, 'outline'> {
  editingId: string | null
  adding: Adding | null
  startEditing: (id: string) => void
  startAdding: (target: Adding) => void
  stopEditing: () => void
}

const SCREEN_READER_INSTRUCTIONS = {
  draggable:
    'Щоб перемістити розділ, натисніть пробіл, пересуньте його стрілками вгору чи вниз і натисніть пробіл ще раз. Клавіша Esc скасовує переміщення.',
}

/** Поле назви для перейменування й додавання розділу. Enter або втрата фокуса зберігають, Esc скасовує. */
function TitleInput({
  initial = '',
  label,
  placeholder,
  onSubmit,
  onCancel,
}: {
  initial?: string
  label: string
  placeholder?: string
  onSubmit: (title: string) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState(initial)

  function commit() {
    const title = value.trim()
    if (title && title !== initial) onSubmit(title)
    else onCancel()
  }

  function onFormSubmit(event: FormEvent) {
    event.preventDefault()
    commit()
  }

  return (
    <form onSubmit={onFormSubmit} className="min-w-0 flex-1">
      <input
        autoFocus
        aria-label={label}
        placeholder={placeholder}
        value={value}
        maxLength={200}
        onChange={(event) => setValue(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel()
        }}
        className={`${inputClass} h-8 py-1`}
      />
    </form>
  )
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface hover:text-fg"
    >
      {children}
    </button>
  )
}

/** Поле ваги розділу. Зберігає значення після Enter або втрати фокуса; некоректне значення відкидає. */
function WeightInput({ label, weight, onChange }: { label: string; weight: number; onChange: (weight: number) => void }) {
  return (
    <input
      type="number"
      min={0}
      max={100}
      step={1}
      defaultValue={weight}
      aria-label={`Вага: ${label}`}
      onBlur={(event) => {
        const value = Number(event.target.value)
        const valid = event.target.value !== '' && Number.isInteger(value) && value >= 0 && value <= 100
        if (valid && value !== weight) onChange(value)
        else event.target.value = String(weight)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
      className="h-7 w-16 shrink-0 rounded-md border bg-surface px-1.5 text-right text-xs tabular-nums text-fg"
    />
  )
}

function ItemBody({ node, depth, ctx, handle }: { node: OutlineNode; depth: number; ctx: Context; handle: ReactNode }) {
  const label = sectionLabel(node)
  const isParent = node.children.length > 0
  const managed = isManaged(node)
  const addingHere = ctx.adding?.parentId === node.id
  const checked = ctx.pendingToggleId === node.id ? !node.completed : node.completed
  const titleClass = `min-w-0 flex-1 text-sm ${depth === 1 ? 'font-bold' : 'font-medium'}`

  const auto = isAutoSection(node)
  const volume = auto ? '' : formatVolume(nodeChars(node), node.targetChars)

  return (
    <>
      <div className="group flex min-h-10 items-center gap-2 rounded-lg px-1 py-1 transition-colors hover:bg-sunken">
        {handle}
        {isParent || isAutoSection(node) ? (
          <span className="size-4 shrink-0" aria-hidden="true" />
        ) : (
          <input
            type="checkbox"
            aria-label={`Завершено: ${label}`}
            className="size-4 shrink-0 accent-accent"
            checked={checked}
            onChange={() => ctx.onToggle(node)}
          />
        )}

        {ctx.editingId === node.id ? (
          <TitleInput
            initial={node.title}
            label={`Нова назва для «${node.title}»`}
            onSubmit={(title) => {
              ctx.onRename(node.id, title)
              ctx.stopEditing()
            }}
            onCancel={ctx.stopEditing}
          />
        ) : (
          <>
            {hasText(node) ? (
              <Link
                to={`/projects/${ctx.projectId}/editor/${node.id}`}
                className={`${titleClass} transition-colors hover:text-accent ${checked && !isParent ? 'text-muted line-through' : ''}`}
              >
                {label}
              </Link>
            ) : (
              <span className={`${titleClass} text-muted`}>{label}</span>
            )}
            {managed && (
              <span className="flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
                {depth < MAX_DEPTH && (
                  <IconAction
                    label={`Додати підрозділ до «${node.title}»`}
                    onClick={() => ctx.startAdding({ kind: 'SUBSECTION', parentId: node.id })}
                  >
                    <Plus size={15} aria-hidden="true" />
                  </IconAction>
                )}
                <IconAction label={`Перейменувати «${node.title}»`} onClick={() => ctx.startEditing(node.id)}>
                  <Pencil size={14} aria-hidden="true" />
                </IconAction>
                <IconAction label={`Видалити «${node.title}»`} onClick={() => ctx.onDelete(node)}>
                  <Trash2 size={14} aria-hidden="true" />
                </IconAction>
              </span>
            )}
            {auto ? (
              <span className="shrink-0 pr-1 text-right text-xs text-muted">формується автоматично</span>
            ) : (
              <>
                {volume && (
                  <span className="hidden w-32 shrink-0 text-right text-xs tabular-nums text-muted sm:block">
                    {volume}
                  </span>
                )}
                {ctx.editWeights && !isParent ? (
                  // key скидає поле до нового значення, коли вага оновилася на сервері
                  <WeightInput
                    key={node.weight}
                    label={label}
                    weight={node.weight}
                    onChange={(weight) => ctx.onWeight(node.id, weight)}
                  />
                ) : (
                  <span className="w-16 shrink-0 pr-1 text-right text-xs font-semibold tabular-nums text-muted">
                    {ctx.editWeights ? nodeWeight(node) : `${node.progress} %`}
                  </span>
                )}
              </>
            )}
          </>
        )}
      </div>

      {(isParent || addingHere) && (
        <div className="ml-[23px] border-l pl-1">
          <SortableList nodes={node.children} depth={depth + 1} ctx={ctx} />
          {addingHere && (
            <div className="flex min-h-10 items-center gap-2 px-1 py-1 pl-14">
              <TitleInput
                label={`Назва нового підрозділу в «${node.title}»`}
                placeholder="Назва підрозділу"
                onSubmit={(title) => {
                  ctx.onCreate({ kind: 'SUBSECTION', parentId: node.id, title })
                  ctx.stopEditing()
                }}
                onCancel={ctx.stopEditing}
              />
            </div>
          )}
        </div>
      )}
    </>
  )
}

function SortableItem({ node, depth, ctx }: { node: OutlineNode; depth: number; ctx: Context }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: node.id,
    attributes: { roleDescription: 'розділ, який можна перемістити' },
  })

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? 'relative z-10 rounded-lg bg-surface shadow-card' : undefined}
    >
      <ItemBody
        node={node}
        depth={depth}
        ctx={ctx}
        handle={
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Перемістити: ${sectionLabel(node)}`}
            className="grid h-7 w-6 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted transition-colors hover:text-fg active:cursor-grabbing"
          >
            <GripVertical size={15} aria-hidden="true" />
          </button>
        }
      />
    </li>
  )
}

/** Список сусідніх розділів, які можна міняти місцями між собою. */
function SortableList({ nodes, depth, ctx }: { nodes: OutlineNode[]; depth: number; ctx: Context }) {
  return (
    <SortableContext items={nodes.map((node) => node.id)} strategy={verticalListSortingStrategy}>
      <ul>
        {nodes.map((node) => (
          <SortableItem key={node.id} node={node} depth={depth} ctx={ctx} />
        ))}
      </ul>
    </SortableContext>
  )
}

/** Обовʼязкові частини з фіксованим місцем: без ручки переміщення. */
function FixedList({ nodes, ctx }: { nodes: OutlineNode[]; ctx: Context }) {
  return (
    <ul>
      {nodes.map((node) => (
        <li key={node.id}>
          <ItemBody
            node={node}
            depth={1}
            ctx={ctx}
            handle={<span className="h-7 w-6 shrink-0" aria-hidden="true" />}
          />
        </li>
      ))}
    </ul>
  )
}

function AddTopLevel({ kind, label, placeholder, ctx }: { kind: 'CHAPTER' | 'APPENDIX'; label: string; placeholder: string; ctx: Context }) {
  const active = ctx.adding?.kind === kind && ctx.adding.parentId === null
  return (
    <div className="flex min-h-10 items-center gap-2 px-1 py-1 pl-14">
      {active ? (
        <TitleInput
          label={label}
          placeholder={placeholder}
          onSubmit={(title) => {
            ctx.onCreate({ kind, parentId: null, title })
            ctx.stopEditing()
          }}
          onCancel={ctx.stopEditing}
        />
      ) : (
        <button
          type="button"
          onClick={() => ctx.startAdding({ kind, parentId: null })}
          className="flex items-center gap-1.5 rounded-md py-1 text-sm font-semibold text-accent hover:underline"
        >
          <Plus size={15} aria-hidden="true" />
          {label}
        </button>
      )}
    </div>
  )
}

/**
 * Конструктор структури: дерево розділів із додаванням, перейменуванням, видаленням
 * і перетягуванням. Обовʼязкові частини з вимог стоять на своїх місцях, а розділи,
 * підрозділи й додатки можна міняти місцями в межах свого рівня.
 */
export function OutlineTree({ outline, ...props }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState<Adding | null>(null)

  const sensors = useSensors(
    // Невеликий поріг відрізняє перетягування від звичайного кліку по ручці.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const ctx: Context = {
    ...props,
    editingId,
    adding,
    startEditing: (id) => {
      setAdding(null)
      setEditingId(id)
    },
    startAdding: (target) => {
      setEditingId(null)
      setAdding(target)
    },
    stopEditing: () => {
      setEditingId(null)
      setAdding(null)
    },
  }

  const titles = new Map(flattenOutline(outline).map(({ node }) => [node.id, sectionLabel(node)]))
  const titleOf = (id: string | number) => titles.get(String(id)) ?? ''

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Взято: «${titleOf(active.id)}».`,
    onDragOver: ({ active, over }) =>
      over ? `«${titleOf(active.id)}» тепер на місці «${titleOf(over.id)}».` : undefined,
    onDragEnd: ({ active, over }) => (over ? `«${titleOf(active.id)}» переміщено.` : 'Переміщення скасовано.'),
    onDragCancel: () => 'Переміщення скасовано.',
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const from = active.data.current?.sortable
    const to = over.data.current?.sortable
    // Розділ можна поставити лише серед своїх сусідів: у межах того самого списку.
    if (!from || !to || from.containerId !== to.containerId) return
    const ids = from.items as string[]
    props.onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
  }

  const front = outline.filter(isFrontPart)
  const chapters = outline.filter((node) => node.kind === 'CHAPTER')
  const appendices = outline.filter((node) => node.kind === 'APPENDIX')
  const back = outline.filter((node) => !isFrontPart(node) && node.kind !== 'CHAPTER' && node.kind !== 'APPENDIX')

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{ announcements, screenReaderInstructions: SCREEN_READER_INSTRUCTIONS }}
    >
      <FixedList nodes={front} ctx={ctx} />
      <SortableList nodes={chapters} depth={1} ctx={ctx} />
      <AddTopLevel kind="CHAPTER" label="Додати розділ" placeholder="Назва розділу" ctx={ctx} />
      <FixedList nodes={back} ctx={ctx} />
      <SortableList nodes={appendices} depth={1} ctx={ctx} />
      <AddTopLevel kind="APPENDIX" label="Додати додаток" placeholder="Назва додатка" ctx={ctx} />
    </DndContext>
  )
}
