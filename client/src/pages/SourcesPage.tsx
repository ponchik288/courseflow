import { NotebookPen, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { SOURCE_TYPES, type FoundSource, type Source, type SourceOrder } from '../api'
import { ProjectError, ProjectSkeleton } from '../components/ProjectState'
import { SourceForm } from '../components/SourceForm'
import { iconButtonClass, inputClass } from '../components/styles'
import { Badge, Button, Card, ConfirmDialog, ErrorText, Skeleton } from '../components/ui'
import { plural } from '../format'
import { useSourceMutations, useSources } from '../queries'

const DOI_PATTERN = /^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)?10\.\d{4,9}\/\S+$/i

const ORDERS: { value: SourceOrder; label: string }[] = [
  { value: 'CITATION', label: 'За згадуванням' },
  { value: 'ALPHABET', label: 'За алфавітом' },
]

/** Ключ результату пошуку, за яким запамʼятовуємо, що його вже додали. */
const resultKey = (result: FoundSource) => result.doi ?? result.title

function SearchResult({
  result,
  added,
  pending,
  onAdd,
}: {
  result: FoundSource
  added: boolean
  pending: boolean
  onAdd: () => void
}) {
  const details = [result.authors.slice(0, 3).join(', '), result.year, result.container].filter(Boolean).join(' · ')
  return (
    <li className="flex items-start gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{result.title}</p>
        {details && <p className="mt-0.5 text-xs text-muted">{details}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <Badge>{SOURCE_TYPES[result.type]}</Badge>
          {result.doi && <span className="truncate text-xs text-muted">DOI: {result.doi}</span>}
        </div>
      </div>
      {added ? (
        <span className="shrink-0 py-1.5 text-xs font-semibold text-success">У бібліотеці</span>
      ) : (
        <Button variant="secondary" size="sm" disabled={pending} onClick={onAdd}>
          <Plus size={14} aria-hidden="true" />
          Додати
        </Button>
      )}
    </li>
  )
}

function LibraryItem({
  source,
  projectId,
  onEdit,
  onDelete,
  onSaveNote,
}: {
  source: Source
  projectId: string
  onEdit: () => void
  onDelete: () => void
  onSaveNote: (note: string) => void
}) {
  const [editingNote, setEditingNote] = useState(false)

  return (
    <li className="flex gap-3 py-4">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-sm font-bold tabular-nums">
        {source.number}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm [overflow-wrap:anywhere]">{source.reference}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <Badge>{SOURCE_TYPES[source.type]}</Badge>
          {source.citedIn.length === 0 ? (
            <Badge tone="warning">ще не цитується в тексті</Badge>
          ) : (
            <span>
              Цитується:{' '}
              {source.citedIn.map((section, index) => (
                <span key={section.id}>
                  {index > 0 && ', '}
                  <Link
                    to={`/projects/${projectId}/editor/${section.id}`}
                    className="font-semibold text-accent hover:underline"
                  >
                    {section.number ?? section.title}
                  </Link>
                </span>
              ))}
            </span>
          )}
        </div>
        {editingNote ? (
          <textarea
            autoFocus
            rows={3}
            maxLength={5000}
            defaultValue={source.note}
            aria-label={`Нотатка до джерела ${source.number}`}
            placeholder="Важливі тези, сторінки, думки щодо цього джерела"
            onBlur={(event) => {
              if (event.target.value !== source.note) onSaveNote(event.target.value)
              setEditingNote(false)
            }}
            className={`mt-3 resize-y ${inputClass}`}
          />
        ) : (
          source.note && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-sunken px-3 py-2 text-sm">{source.note}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-0.5 sm:flex-row">
        <button
          type="button"
          onClick={() => setEditingNote(true)}
          aria-label={`Нотатка до джерела ${source.number}`}
          title="Нотатка"
          className={iconButtonClass}
        >
          <NotebookPen size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Редагувати джерело ${source.number}`}
          title="Редагувати"
          className={iconButtonClass}
        >
          <Pencil size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Видалити джерело ${source.number}`}
          title="Видалити"
          className={iconButtonClass}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>
    </li>
  )
}

export function SourcesPage() {
  const { id } = useParams()
  const library = useSources(id)
  const { add, addByDoi, update, remove, search, setOrder } = useSourceMutations(id)
  const [query, setQuery] = useState('')
  const [added, setAdded] = useState<string[]>([])
  /** undefined — форма закрита; null — нове джерело; обʼєкт — редагування. */
  const [editing, setEditing] = useState<Source | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<Source | null>(null)

  if (library.isPending) return <ProjectSkeleton />
  if (library.isError) return <ProjectError error={library.error} onRetry={() => library.refetch()} />

  const { sources, order } = library.data
  const isDoi = DOI_PATTERN.test(query.trim())
  const uncited = sources.filter((source) => source.citedIn.length === 0).length

  function onSearch(event: FormEvent) {
    event.preventDefault()
    const text = query.trim()
    if (!text) return
    add.reset()
    if (isDoi) {
      search.reset()
      addByDoi.mutate(text, { onSuccess: () => setQuery('') })
    } else {
      addByDoi.reset()
      search.mutate(text)
    }
  }

  function addFound(result: FoundSource) {
    const { existingId: _existingId, ...fields } = result
    add.mutate(fields, { onSuccess: () => setAdded((keys) => [...keys, resultKey(result)]) })
  }

  function closeForm() {
    setEditing(undefined)
    add.reset()
    update.reset()
  }

  function submitForm(values: Record<string, unknown>) {
    if (editing) update.mutate({ id: editing.id, ...values }, { onSuccess: closeForm })
    else add.mutate(values, { onSuccess: closeForm })
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold md:text-3xl">Література</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Джерела роботи та список використаних джерел, оформлений за ДСТУ 8302:2015. Посилання в текст
            вставляються в редакторі, а номери розставляються самі.
          </p>
        </div>
        <Button variant="secondary" onClick={() => setEditing(null)}>
          <Plus size={16} aria-hidden="true" />
          Додати вручну
        </Button>
      </div>

      <Card className="mt-6 p-5">
        <form onSubmit={onSearch} className="flex flex-wrap gap-2">
          <label className="min-w-0 flex-1 basis-64">
            <span className="sr-only">Пошук публікацій або DOI</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Назва, автор, ключові слова або DOI"
              className={inputClass}
            />
          </label>
          <Button type="submit" disabled={search.isPending || addByDoi.isPending || query.trim().length < 3}>
            <Search size={16} aria-hidden="true" />
            {isDoi ? 'Додати за DOI' : 'Знайти публікації'}
          </Button>
        </form>
        <p className="mt-2 text-xs text-muted">
          Пошук іде в базі Crossref: це справжні публікації з перевіреними метаданими. Книги, методички та сайти,
          яких там немає, додавайте вручну.
        </p>

        <div className="mt-3 space-y-2">
          <ErrorText error={search.error ?? addByDoi.error} />
          {!editing && editing !== null && <ErrorText error={add.error} />}
        </div>

        {search.isPending && (
          <div role="status" className="mt-3 space-y-2">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
            <span className="sr-only">Пошук публікацій</span>
          </div>
        )}
        {search.data && !search.isPending && (
          <>
            {search.data.length === 0 ? (
              <p className="mt-4 text-sm text-muted">Нічого не знайдено. Спробуйте інші слова або англійську назву.</p>
            ) : (
              <ul className="mt-2 divide-y">
                {search.data.map((result) => (
                  <SearchResult
                    key={resultKey(result)}
                    result={result}
                    added={Boolean(result.existingId) || added.includes(resultKey(result))}
                    pending={add.isPending}
                    onAdd={() => addFound(result)}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </Card>

      <section aria-labelledby="library-heading" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="library-heading" className="text-lg font-bold">
              Список використаних джерел
            </h2>
            {sources.length > 0 && (
              <p className="text-sm text-muted">
                {sources.length} {plural(sources.length, 'джерело', 'джерела', 'джерел')}
                {uncited > 0 && `, з них ${uncited} без посилань у тексті`}
              </p>
            )}
          </div>
          <div className="inline-flex rounded-lg border bg-surface p-1" role="group" aria-label="Порядок джерел у списку">
            {ORDERS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={order === value}
                disabled={setOrder.isPending}
                onClick={() => order !== value && setOrder.mutate(value)}
                className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
                  order === value ? 'bg-accent-soft text-accent' : 'text-muted hover:text-fg'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-2">
          <ErrorText error={setOrder.error ?? remove.error ?? (editing === undefined ? update.error : null)} />
        </div>

        {sources.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-dashed px-6 py-10 text-center">
            <h3 className="font-bold">У бібліотеці ще немає джерел</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              Знайдіть публікацію за назвою, вставте DOI або додайте книгу чи сайт вручну. Список літератури
              складеться сам.
            </p>
          </div>
        ) : (
          <Card className="mt-3 px-5 py-1">
            <ol className="divide-y">
              {sources.map((source) => (
                <LibraryItem
                  key={source.id}
                  source={source}
                  projectId={id!}
                  onEdit={() => setEditing(source)}
                  onDelete={() => setDeleting(source)}
                  onSaveNote={(note) => update.mutate({ id: source.id, note })}
                />
              ))}
            </ol>
          </Card>
        )}
      </section>

      <SourceForm
        open={editing !== undefined}
        source={editing ?? null}
        pending={add.isPending || update.isPending}
        error={editing ? update.error : editing === null ? add.error : null}
        onSubmit={submitForm}
        onClose={closeForm}
      />

      <ConfirmDialog
        open={deleting !== null}
        title="Видалити джерело?"
        text={
          deleting && deleting.citedIn.length > 0
            ? `На це джерело є посилання в тексті: ${deleting.citedIn
                .map((section) => section.number ?? section.title)
                .join(', ')}. Після видалення там зʼявиться «[?]», і посилання доведеться прибрати або замінити.`
            : 'Джерело буде видалено з бібліотеки. У тексті на нього немає посилань.'
        }
        confirmLabel="Видалити"
        pending={remove.isPending}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id)
          setDeleting(null)
        }}
        onClose={() => setDeleting(null)}
      />
    </>
  )
}
