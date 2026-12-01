import { useState } from 'react'
import { Link } from 'react-router-dom'
import { SOURCE_TYPES } from '../api'
import { inputClass } from '../components/styles'
import { Badge, Button, ErrorState, Modal, Skeleton } from '../components/ui'
import { useSources } from '../queries'

interface Props {
  projectId: string
  /** Посилання, яке редагують, або null для нового. */
  initial: { sourceIds: string[]; pages: string } | null
  onInsert: (sourceIds: string[], pages: string) => void
  onClose: () => void
}

function Picker({ projectId, initial, onInsert, onClose }: Props) {
  const sources = useSources(projectId)
  const [selected, setSelected] = useState<string[]>(initial?.sourceIds ?? [])
  const [pages, setPages] = useState(initial?.pages ?? '')
  const [filter, setFilter] = useState('')

  const all = sources.data?.sources ?? []
  const needle = filter.trim().toLowerCase()
  const shown = needle ? all.filter((source) => source.reference.toLowerCase().includes(needle)) : all

  function toggle(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  return (
    <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
      <div className="border-b p-5 pb-4">
        <h2 className="text-lg font-bold">{initial ? 'Змінити посилання' : 'Посилання на джерело'}</h2>
        <p className="mt-1 text-sm text-muted">
          Позначте одне або кілька джерел. Номер у дужках зʼявиться сам і оновлюватиметься разом зі списком.
        </p>
        {all.length > 5 && (
          <input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Пошук за автором чи назвою"
            aria-label="Пошук серед джерел"
            className={`mt-3 ${inputClass}`}
          />
        )}
      </div>

      <div className="min-h-24 flex-1 overflow-y-auto p-3">
        {sources.isPending && (
          <div role="status" className="space-y-2 p-2">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <span className="sr-only">Завантаження джерел</span>
          </div>
        )}
        {sources.isError && <ErrorState error={sources.error} onRetry={() => sources.refetch()} />}
        {sources.data && all.length === 0 && (
          <p className="p-4 text-center text-sm text-muted">
            У бібліотеці ще немає джерел.{' '}
            <Link to={`/projects/${projectId}/sources`} className="font-semibold text-accent hover:underline">
              Додати на сторінці «Література»
            </Link>
          </p>
        )}
        {all.length > 0 && shown.length === 0 && (
          <p className="p-4 text-center text-sm text-muted">За цим запитом нічого не знайдено.</p>
        )}
        <ul>
          {shown.map((source) => (
            <li key={source.id}>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg p-2 transition-colors hover:bg-sunken has-checked:bg-accent-soft">
                <input
                  type="checkbox"
                  className="mt-1 size-4 shrink-0 accent-accent"
                  checked={selected.includes(source.id)}
                  onChange={() => toggle(source.id)}
                />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="line-clamp-3">{source.reference}</span>
                  <span className="mt-1 block">
                    <Badge>{SOURCE_TYPES[source.type]}</Badge>
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-end gap-3 border-t p-5 pt-4">
        <label className="block min-w-40 flex-1">
          <span className="text-sm font-semibold">Сторінки</span>
          <input
            value={pages}
            onChange={(event) => setPages(event.target.value)}
            disabled={selected.length !== 1}
            placeholder="35 або 58–61"
            maxLength={30}
            className={`mt-1.5 disabled:opacity-50 ${inputClass}`}
          />
          <span className="mt-1 block text-xs text-muted">Для книжок і великих праць. Лише для одного джерела.</span>
        </label>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose}>
            Скасувати
          </Button>
          <Button disabled={selected.length === 0} onClick={() => onInsert(selected, pages)}>
            {initial ? 'Зберегти' : 'Вставити'}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Вікно вибору джерел для посилання в тексті. Вміст створюється заново за кожного відкриття. */
export function CitationDialog({ open, ...props }: Props & { open: boolean }) {
  return (
    <Modal open={open} onClose={props.onClose} label="Посилання на джерело" className="m-auto w-[min(40rem,calc(100vw-2rem))]">
      <Picker {...props} />
    </Modal>
  )
}
