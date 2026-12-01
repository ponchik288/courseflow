import { ListPlus, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import type { Defense, DefenseQuestion } from '../api'
import { iconButtonClass, inputClass } from '../components/styles'
import { Button, Card, ErrorText, ProgressBar } from '../components/ui'
import type { useDefenseMutations } from '../queries'

type Mutations = ReturnType<typeof useDefenseMutations>

function QuestionCard({ question, index, mutations }: { question: DefenseQuestion; index: number; mutations: Mutations }) {
  return (
    <li className="rounded-2xl border bg-surface p-4 shadow-card">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-xs font-bold tabular-nums">
          {index + 1}
        </span>
        <p className="min-w-0 flex-1 pt-1 text-sm font-semibold [overflow-wrap:anywhere]">{question.text}</p>
        <button
          type="button"
          onClick={() => mutations.removeQuestion.mutate(question.id)}
          aria-label={`Видалити запитання ${index + 1}`}
          title="Видалити запитання"
          className={iconButtonClass}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>
      <label className="mt-3 block">
        <span className="sr-only">Відповідь на запитання {index + 1}</span>
        <textarea
          key={question.answer}
          rows={3}
          maxLength={5000}
          defaultValue={question.answer}
          onBlur={(event) => {
            if (event.target.value !== question.answer) mutations.updateQuestion.mutate({ id: question.id, answer: event.target.value })
          }}
          placeholder="Коротка відповідь своїми словами: два-три речення"
          className={`resize-y ${inputClass}`}
        />
      </label>
      <label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          className="size-4 accent-accent"
          checked={question.prepared}
          onChange={() => mutations.updateQuestion.mutate({ id: question.id, prepared: !question.prepared })}
        />
        Відповідь відпрацьовано
      </label>
    </li>
  )
}

/** Імовірні запитання комісії з підготовленими відповідями. */
export function QuestionsTab({ defense, mutations }: { defense: Defense; mutations: Mutations }) {
  const [text, setText] = useState('')
  const { questions } = defense
  const prepared = questions.filter((question) => question.prepared).length
  const error =
    mutations.addTypicalQuestions.error ??
    mutations.addQuestion.error ??
    mutations.updateQuestion.error ??
    mutations.removeQuestion.error

  function onAdd(event: FormEvent) {
    event.preventDefault()
    if (!text.trim()) return
    mutations.addQuestion.mutate(text, { onSuccess: () => setText('') })
  }

  return (
    <>
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="text-sm font-semibold text-muted">Готові відповіді</h2>
            <p className="mt-0.5 text-2xl font-extrabold">
              {prepared} <span className="text-muted">з {questions.length}</span>
            </p>
          </div>
          <Button
            variant="secondary"
            disabled={mutations.addTypicalQuestions.isPending}
            onClick={() => mutations.addTypicalQuestions.mutate()}
          >
            <ListPlus size={16} aria-hidden="true" />
            Додати типові запитання
          </Button>
        </div>
        {questions.length > 0 && (
          <div className="mt-3">
            <ProgressBar value={Math.round((prepared / questions.length) * 100)} label="Частка відпрацьованих відповідей" />
          </div>
        )}
        <form onSubmit={onAdd} className="mt-4 flex flex-wrap gap-2 border-t pt-4">
          <label className="min-w-0 flex-1 basis-64">
            <span className="sr-only">Власне запитання</span>
            <input
              value={text}
              maxLength={500}
              onChange={(event) => setText(event.target.value)}
              placeholder="Запитання, яке може поставити комісія чи керівник"
              className={inputClass}
            />
          </label>
          <Button type="submit" disabled={mutations.addQuestion.isPending || text.trim().length < 3}>
            <Plus size={16} aria-hidden="true" />
            Додати
          </Button>
        </form>
        <div className="mt-2">
          <ErrorText error={error} />
        </div>
      </Card>

      {questions.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed px-6 py-10 text-center">
          <h2 className="font-bold">Запитань ще немає</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            Додайте десять типових запитань про технології, архітектуру, тестування й обмеження роботи або впишіть власні.
          </p>
        </div>
      ) : (
        <ol className="mt-4 space-y-3">
          {questions.map((question, index) => (
            <QuestionCard key={question.id} question={question} index={index} mutations={mutations} />
          ))}
        </ol>
      )}
    </>
  )
}
