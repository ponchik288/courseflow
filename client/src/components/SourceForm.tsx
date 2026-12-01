import { useState, type FormEvent } from 'react'
import { ApiError, SOURCE_TYPES, type Source, type SourceType } from '../api'
import { inputClass } from './styles'
import { Button, ErrorText, Field, Modal } from './ui'

/** Текстові поля джерела: ті, яких немає у формі для вибраного типу, надсилаються порожніми. */
const TEXT_FIELDS = ['container', 'volume', 'issue', 'pages', 'city', 'publisher', 'doi', 'url', 'accessedAt'] as const

/** Які поля показувати для кожного типу джерела. */
const VISIBLE: Record<SourceType, (typeof TEXT_FIELDS)[number][]> = {
  ARTICLE: ['container', 'volume', 'issue', 'pages', 'doi', 'url'],
  BOOK: ['city', 'publisher', 'pages', 'url'],
  WEBSITE: ['container', 'url', 'accessedAt'],
  OTHER: ['city', 'publisher', 'pages', 'url'],
}

const today = () => new Date().toISOString().slice(0, 10)

interface Props {
  /** Джерело, яке редагують, або null для нового. */
  source: Source | null
  pending: boolean
  error: unknown
  onSubmit: (values: Record<string, unknown>) => void
  onClose: () => void
}

function Form({ source, pending, error, onSubmit, onClose }: Props) {
  const [type, setType] = useState<SourceType>(source?.type ?? 'BOOK')
  const [values, setValues] = useState<Record<string, unknown> | null>(null)
  const shows = (field: (typeof TEXT_FIELDS)[number]) => VISIBLE[type].includes(field)
  // Сервер відповідає 409, коли схоже джерело вже є: тоді пропонуємо додати попри це.
  const duplicate = !source && error instanceof ApiError && error.status === 409

  function collect(form: HTMLFormElement): Record<string, unknown> {
    const data = Object.fromEntries(new FormData(form))
    const authors = String(data.authors ?? '')
      .split(/[,;\n]/)
      .map((author) => author.trim())
      .filter(Boolean)
    const empty = Object.fromEntries(TEXT_FIELDS.map((field) => [field, '']))
    return { ...empty, ...data, type, authors }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const collected = collect(event.currentTarget)
    setValues(collected)
    onSubmit(collected)
  }

  return (
    <form onSubmit={submit} className="flex max-h-[calc(100dvh-2rem)] flex-col">
      <div className="border-b p-5 pb-4">
        <h2 className="text-lg font-bold">{source ? 'Редагувати джерело' : 'Додати джерело вручну'}</h2>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        <label className="block">
          <span className="text-sm font-semibold">Тип джерела</span>
          <select
            value={type}
            onChange={(event) => setType(event.target.value as SourceType)}
            className={`mt-1.5 ${inputClass}`}
          >
            {Object.entries(SOURCE_TYPES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-sm font-semibold">Назва</span>
          <textarea
            name="title"
            rows={2}
            required
            maxLength={500}
            defaultValue={source?.title}
            className={`mt-1.5 resize-y ${inputClass}`}
          />
        </label>

        <Field
          label="Автори"
          name="authors"
          defaultValue={source?.authors.join(', ')}
          placeholder="Шевченко Т. Г., Франко І. Я."
          hint="Через кому, у вигляді «Прізвище І. Б.». Для сайту без автора лишіть порожнім."
        />

        <div className="grid gap-4 sm:grid-cols-2">
          {type !== 'WEBSITE' && (
            <Field label="Рік" name="year" inputMode="numeric" pattern="\d{4}" defaultValue={source?.year ?? ''} />
          )}
          {shows('container') && (
            <Field
              label={type === 'WEBSITE' ? 'Назва сайту' : 'Журнал або збірник'}
              name="container"
              defaultValue={source?.container}
            />
          )}
          {shows('volume') && <Field label="Том" name="volume" defaultValue={source?.volume} />}
          {shows('issue') && <Field label="Номер" name="issue" defaultValue={source?.issue} />}
          {shows('city') && <Field label="Місто" name="city" defaultValue={source?.city} />}
          {shows('publisher') && <Field label="Видавництво" name="publisher" defaultValue={source?.publisher} />}
          {shows('pages') && (
            <Field
              label={type === 'ARTICLE' ? 'Сторінки' : 'Кількість сторінок'}
              name="pages"
              placeholder={type === 'ARTICLE' ? '12–20' : '320'}
              defaultValue={source?.pages}
            />
          )}
          {shows('doi') && <Field label="DOI" name="doi" placeholder="10.1000/xyz123" defaultValue={source?.doi ?? ''} />}
          {shows('accessedAt') && (
            <Field
              label="Дата звернення"
              name="accessedAt"
              type="date"
              defaultValue={source?.accessedAt?.slice(0, 10) ?? today()}
            />
          )}
        </div>

        {shows('url') && (
          <Field
            label="Адреса в інтернеті"
            name="url"
            type="url"
            required={type === 'WEBSITE'}
            placeholder="https://"
            defaultValue={source?.url ?? ''}
          />
        )}
      </div>

      <div className="space-y-3 border-t p-5 pt-4">
        <ErrorText error={error} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Скасувати
          </Button>
          {duplicate && values && (
            <Button variant="secondary" disabled={pending} onClick={() => onSubmit({ ...values, force: true })}>
              Додати все одно
            </Button>
          )}
          <Button type="submit" disabled={pending}>
            {source ? 'Зберегти' : 'Додати'}
          </Button>
        </div>
      </div>
    </form>
  )
}

/** Вікно додавання або редагування джерела. Набір полів залежить від типу джерела. */
export function SourceForm({ open, ...props }: Props & { open: boolean }) {
  return (
    <Modal open={open} onClose={props.onClose} label="Джерело" className="m-auto w-[min(40rem,calc(100vw-2rem))]">
      <Form {...props} />
    </Modal>
  )
}
