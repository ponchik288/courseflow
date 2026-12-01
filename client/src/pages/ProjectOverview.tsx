import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Archive, ArchiveRestore, Settings2, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, PROJECT_TYPES } from '../api'
import { NextSteps } from '../components/NextSteps'
import { ProjectSettings } from '../components/ProjectSettings'
import { ProjectError, ProjectSkeleton } from '../components/ProjectState'
import { RouteMap } from '../components/RouteMap'
import { Badge, Button, Card, ConfirmDialog, ErrorText, ProgressBar, ProgressRing } from '../components/ui'
import { deadlineInfo, flattenLeaves, formatDate, isAutoSection, plural, sectionLabel } from '../format'
import { useProject } from '../queries'

const DEADLINE_TONE_CLASS = { muted: 'text-muted', warning: 'text-warning', danger: 'text-danger' }

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border bg-surface p-4 shadow-card">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1.5">{children}</dd>
    </div>
  )
}

export function ProjectOverview() {
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const project = useProject(id)
  const [confirmDelete, setConfirmDelete] = useState(false)
  // Вікно параметрів відкривається й за адресою з ?edit=1: так на нього посилаються поради.
  const [searchParams, setSearchParams] = useSearchParams()
  const editing = searchParams.has('edit')
  const setEditing = (open: boolean) => setSearchParams(open ? { edit: '1' } : {}, { replace: true })

  const archive = useMutation({
    mutationFn: (archived: boolean) => api(`/projects/${id}`, { method: 'PATCH', body: { archived } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects'] }),
  })

  const remove = useMutation({
    mutationFn: () => api(`/projects/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      navigate('/dashboard')
      // Спершу прибираємо кеш видаленої роботи, щоб її не намагалися перезавантажити.
      queryClient.removeQueries({ queryKey: ['projects', id] })
      return queryClient.invalidateQueries({ queryKey: ['projects'], exact: true })
    },
  })

  if (project.isPending) return <ProjectSkeleton />
  if (project.isError) return <ProjectError error={project.error} onRetry={() => project.refetch()} />

  const data = project.data
  const leaves = flattenLeaves(data.outline).filter((node) => !isAutoSection(node))
  const doneCount = leaves.filter((node) => node.completed).length
  const deadline = deadlineInfo(data.deadline)
  const meta = [PROJECT_TYPES[data.type], data.university, data.faculty].filter(Boolean)

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <p className="text-sm text-muted">{meta.join(' · ')}</p>
          <h1 className="mt-1 text-2xl font-extrabold leading-tight md:text-3xl">{data.topic}</h1>
          {data.supervisor && (
            <p className="mt-2 text-sm text-muted">
              Керівник: <span className="font-medium text-fg">{data.supervisor}</span>
            </p>
          )}
          {data.archived && (
            <div className="mt-3">
              <Badge tone="warning">В архіві</Badge>
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            <Settings2 size={15} aria-hidden="true" />
            Параметри
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => archive.mutate(!data.archived)}
            disabled={archive.isPending}
          >
            {data.archived ? (
              <ArchiveRestore size={15} aria-hidden="true" />
            ) : (
              <Archive size={15} aria-hidden="true" />
            )}
            {data.archived ? 'Повернути з архіву' : 'В архів'}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={15} aria-hidden="true" />
            Видалити
          </Button>
        </div>
      </div>
      <div className="mt-2">
        <ErrorText error={archive.error ?? remove.error} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Готовність">
          <div className="flex items-center gap-3">
            <ProgressRing value={data.progress} />
            <span className="text-2xl font-extrabold tabular-nums">{data.progress}%</span>
          </div>
        </Stat>
        <Stat label="Розділи">
          <span className="text-2xl font-extrabold tabular-nums">
            {doneCount} <span className="text-muted">/ {leaves.length}</span>
          </span>
          <span className="mt-0.5 block text-xs text-muted">завершено</span>
        </Stat>
        <Stat label="Термін">
          {data.deadline ? (
            <>
              <span className="block text-lg font-extrabold leading-8">{formatDate(data.deadline)}</span>
              {deadline && (
                <span className={`mt-0.5 block text-xs font-semibold ${DEADLINE_TONE_CLASS[deadline.tone]}`}>
                  {deadline.label}
                </span>
              )}
            </>
          ) : (
            <span className="text-lg font-extrabold leading-8 text-muted">не задано</span>
          )}
        </Stat>
        <Stat label="Джерела">
          <span className="text-2xl font-extrabold tabular-nums">{data.sourcesCount}</span>
          <span className="mt-0.5 block text-xs text-muted">
            {plural(data.sourcesCount, 'публікація', 'публікації', 'публікацій')} у бібліотеці
          </span>
        </Stat>
      </dl>

      <section aria-label="Наступний крок" className="mt-4">
        <NextSteps projectId={data.id} />
      </section>

      <section aria-labelledby="route-heading" className="mt-8">
        <h2 id="route-heading" className="text-lg font-bold">
          Маршрут роботи
        </h2>
        <Card className="mt-3 p-3">
          <RouteMap projectId={data.id} />
        </Card>
      </section>

      <section aria-labelledby="parts-heading" className="mt-8">
        <div className="flex items-center justify-between gap-3">
          <h2 id="parts-heading" className="text-lg font-bold">
            Частини роботи
          </h2>
          <Link to="outline" className="py-1 text-sm font-semibold text-accent hover:underline">
            Відкрити структуру
          </Link>
        </div>
        <Card className="mt-3 px-5 py-2">
          <ul className="divide-y">
            {data.outline.map((node) => (
              <li key={node.id} className="flex items-center gap-4 py-3">
                <span className="min-w-0 flex-1 truncate text-sm font-medium" title={sectionLabel(node)}>
                  {sectionLabel(node)}
                </span>
                {isAutoSection(node) ? (
                  <span className="shrink-0 text-xs text-muted">формується автоматично</span>
                ) : (
                  <>
                    <div className="w-20 shrink-0 sm:w-40">
                      <ProgressBar value={node.progress} label={`Готовність: ${node.title}`} />
                    </div>
                    <span className="w-10 shrink-0 text-right text-sm font-semibold tabular-nums">
                      {node.progress}%
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <ProjectSettings open={editing} project={data} onClose={() => setEditing(false)} />

      <ConfirmDialog
        open={confirmDelete}
        title="Видалити роботу?"
        text="Структуру, тексти розділів і джерела цієї роботи буде видалено назавжди. Якщо робота ще може знадобитися, краще перенести її в архів."
        confirmLabel="Видалити назавжди"
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  )
}
