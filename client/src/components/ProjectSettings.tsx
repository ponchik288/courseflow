import type { FormEvent } from 'react'
import { PROJECT_TYPES, type ProjectSummary } from '../api'
import { useUpdateProject } from '../queries'
import { inputClass } from './styles'
import { Button, ErrorText, Field, Modal } from './ui'

function Form({ project, onClose }: { project: ProjectSummary; onClose: () => void }) {
  const update = useUpdateProject(project.id)

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    update.mutate({ ...data, deadline: data.deadline || null }, { onSuccess: onClose })
  }

  return (
    <form onSubmit={onSubmit} className="flex max-h-[calc(100dvh-2rem)] flex-col">
      <div className="border-b p-5 pb-4">
        <h2 className="text-lg font-bold">Параметри роботи</h2>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        <label className="block">
          <span className="text-sm font-semibold">Тема роботи</span>
          <textarea
            name="topic"
            rows={3}
            required
            minLength={5}
            defaultValue={project.topic}
            className={`mt-1.5 resize-y ${inputClass}`}
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-semibold">Тип роботи</span>
            <select name="type" defaultValue={project.type} className={`mt-1.5 ${inputClass}`}>
              {Object.entries(PROJECT_TYPES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <Field
            label="Термін здачі"
            name="deadline"
            type="date"
            defaultValue={project.deadline?.slice(0, 10) ?? ''}
            hint="Від нього рахуються календарний план і темп."
          />
          <Field
            label="Цільовий обсяг, сторінок"
            name="targetPages"
            type="number"
            min={5}
            max={300}
            required
            defaultValue={project.targetPages}
            hint="Ділиться між розділами пропорційно до їхніх ваг."
          />
          <Field label="Науковий керівник" name="supervisor" defaultValue={project.supervisor} />
          <Field label="Університет" name="university" defaultValue={project.university} />
          <Field label="Факультет" name="faculty" defaultValue={project.faculty} />
        </div>
      </div>

      <div className="space-y-3 border-t p-5 pt-4">
        <ErrorText error={update.error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Скасувати
          </Button>
          <Button type="submit" disabled={update.isPending}>
            Зберегти
          </Button>
        </div>
      </div>
    </form>
  )
}

/** Вікно параметрів роботи: тема, термін здачі, цільовий обсяг і дані про керівника. */
export function ProjectSettings({
  open,
  project,
  onClose,
}: {
  open: boolean
  project: ProjectSummary
  onClose: () => void
}) {
  return (
    <Modal open={open} onClose={onClose} label="Параметри роботи" className="m-auto w-[min(40rem,calc(100vw-2rem))]">
      <Form project={project} onClose={onClose} />
    </Modal>
  )
}
