import { Check, CircleAlert, CircleCheck, FileDown, FileText } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { ExportInfo, ProjectDetails } from '../api'
import { ProjectError, ProjectSkeleton } from '../components/ProjectState'
import { buttonClass, inputClass } from '../components/styles'
import { Button, Card, ErrorText, Field, Skeleton } from '../components/ui'
import { plural } from '../format'
import { useExportInfo, useProject, useUpdateProject } from '../queries'

function ReviewLine({ projectId, review }: { projectId: string; review: ExportInfo['review'] }) {
  const link = (
    <Link to={`/projects/${projectId}/review`} className="font-semibold text-accent hover:underline">
      Відкрити перевірку
    </Link>
  )
  if (review.errors > 0) {
    return (
      <p className="flex items-start gap-2 text-sm">
        <CircleAlert size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
        <span>
          Перевірка знайшла {review.errors} {plural(review.errors, 'помилку', 'помилки', 'помилок')}: документ сформується, але
          буде неповним. {link}
        </span>
      </p>
    )
  }
  return (
    <p className="flex items-start gap-2 text-sm">
      <CircleCheck size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
      <span>
        Помилок немає
        {review.warnings > 0 && `, ${review.warnings} ${plural(review.warnings, 'попередження', 'попередження', 'попереджень')}`}.{' '}
        {link}
      </span>
    </p>
  )
}

function DownloadCard({ projectId }: { projectId: string }) {
  const info = useExportInfo(projectId)

  if (info.isPending) return <Skeleton className="h-40 rounded-2xl" />
  if (info.isError) return <ProjectError error={info.error} onRetry={() => info.refetch()} />

  const { fileName, pages, review } = info.data
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 basis-72 items-center gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <FileText size={24} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-bold" title={fileName}>
              {fileName}
            </p>
            <p className="text-sm text-muted">
              ≈ {pages} {plural(pages, 'сторінка', 'сторінки', 'сторінок')} · Microsoft Word
            </p>
          </div>
        </div>
        <a href={`/api/projects/${projectId}/export/docx`} download className={buttonClass('primary')}>
          <FileDown size={17} aria-hidden="true" />
          Завантажити DOCX
        </a>
      </div>
      <div className="mt-4 border-t pt-4">
        <ReviewLine projectId={projectId} review={review} />
        <p className="mt-2 text-xs text-muted">
          Номери сторінок у змісті розраховано під час експорту. Якщо зміните текст уже у Word, клацніть по змісту правою
          кнопкою миші й виберіть «Оновити поле».
        </p>
      </div>
    </Card>
  )
}

function TitlePageForm({ project }: { project: ProjectDetails }) {
  const update = useUpdateProject(project.id)
  const [saved, setSaved] = useState(false)

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    update.mutate({ ...data, studentFemale: data.studentFemale === 'true' }, { onSuccess: () => setSaved(true) })
  }

  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold">Титульна сторінка</h2>
      <p className="mt-0.5 text-sm text-muted">
        Тема береться з параметрів роботи. Якщо кафедра дала власний зразок титульної сторінки, поправте її вже у Word.
      </p>
      <form onSubmit={onSubmit} onChange={() => setSaved(false)} className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Міністерство" name="ministry" defaultValue={project.ministry} maxLength={200} />
          <Field
            label="Університет"
            name="university"
            defaultValue={project.university}
            placeholder="Львівський національний університет імені Івана Франка"
            hint="Повна назва: на титульній сторінці вона пишеться великими літерами."
          />
          <Field label="Факультет" name="faculty" defaultValue={project.faculty} placeholder="електроніки та компʼютерних технологій" />
          <Field label="Кафедра" name="department" defaultValue={project.department} maxLength={200} />
          <Field label="Студент" name="student" defaultValue={project.student} placeholder="Прізвище Імʼя По батькові" maxLength={200} />
          <Field label="Група" name="studentGroup" defaultValue={project.studentGroup} placeholder="ФЕІ-35" maxLength={50} />
          <label className="block">
            <span className="text-sm font-semibold">Підпис виконавця</span>
            <select name="studentFemale" defaultValue={String(project.studentFemale)} className={`mt-1.5 ${inputClass}`}>
              <option value="false">Виконав: студент групи…</option>
              <option value="true">Виконала: студентка групи…</option>
            </select>
          </label>
          <Field
            label="Спеціальність"
            name="specialty"
            defaultValue={project.specialty}
            maxLength={200}
            hint="Необовʼязково. Якщо порожньо, рядка на титульній сторінці не буде."
          />
          <Field label="Науковий керівник" name="supervisor" defaultValue={project.supervisor} placeholder="Прізвище І. Б." />
          <Field
            label="Посада та ступінь керівника"
            name="supervisorTitle"
            defaultValue={project.supervisorTitle}
            placeholder="доц., канд. фіз.-мат. наук"
            maxLength={200}
          />
          <Field label="Місто" name="city" defaultValue={project.city} maxLength={100} />
          <Field
            label="Рік"
            name="year"
            inputMode="numeric"
            pattern="\d{4}"
            defaultValue={project.year ?? ''}
            placeholder={project.deadline?.slice(0, 4) ?? 'поточний'}
            hint="Якщо порожньо, береться рік терміну здачі."
          />
        </div>
        <ErrorText error={update.error} />
        <div className="flex items-center justify-end gap-3">
          {saved && (
            <span role="status" className="flex items-center gap-1.5 text-sm text-muted">
              <Check size={15} aria-hidden="true" />
              Збережено
            </span>
          )}
          <Button type="submit" disabled={update.isPending}>
            Зберегти дані
          </Button>
        </div>
      </form>
    </Card>
  )
}

function RulesCard({ projectId }: { projectId: string }) {
  const info = useExportInfo(projectId)
  if (!info.data) return null
  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold">Що застосунок оформлює сам</h2>
      <p className="mt-0.5 text-sm text-muted">Правила взято з вимог до курсової роботи. У редакторі їх налаштовувати не потрібно.</p>
      <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {info.data.rules.map((rule) => (
          <div key={rule.label}>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted">{rule.label}</dt>
            <dd className="mt-0.5 text-sm">{rule.value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

export function ExportPage() {
  const { id } = useParams()
  const project = useProject(id)

  if (project.isPending) return <ProjectSkeleton />
  if (project.isError) return <ProjectError error={project.error} onRetry={() => project.refetch()} />

  return (
    <>
      <h1 className="text-2xl font-extrabold md:text-3xl">Експорт у Word</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Готовий документ із титульною сторінкою, змістом, нумерацією рисунків і таблиць та списком використаних джерел.
      </p>
      <div className="mt-6 space-y-6">
        <DownloadCard projectId={project.data.id} />
        <TitlePageForm project={project.data} />
        <RulesCard projectId={project.data.id} />
      </div>
    </>
  )
}
