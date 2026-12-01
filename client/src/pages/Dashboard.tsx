import { Plus, Route as RouteIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PROJECT_TYPES, type ProjectSummary } from '../api'
import { buttonClass } from '../components/styles'
import { Badge, ErrorState, ProgressBar, Skeleton } from '../components/ui'
import { deadlineInfo, plural } from '../format'
import { useProjects } from '../queries'

type Tab = 'active' | 'archived'

function ProjectCard({ project }: { project: ProjectSummary }) {
  const deadline = deadlineInfo(project.deadline)
  return (
    <Link
      to={`/projects/${project.id}`}
      className="flex flex-col rounded-2xl border bg-surface p-5 shadow-card transition-colors hover:border-accent"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="accent">{PROJECT_TYPES[project.type]}</Badge>
        {deadline && <Badge tone={deadline.tone}>{deadline.label}</Badge>}
      </div>
      <h2 className="mt-3 line-clamp-3 flex-1 text-base font-bold leading-snug">{project.topic}</h2>
      <div className="mt-4 flex items-center gap-3">
        <div className="flex-1">
          <ProgressBar value={project.progress} label="Готовність роботи" />
        </div>
        <span className="text-sm font-bold tabular-nums">{project.progress}%</span>
      </div>
    </Link>
  )
}

export function Dashboard() {
  const projects = useProjects()
  const [tab, setTab] = useState<Tab>('active')

  const all = projects.data ?? []
  const active = all.filter((project) => !project.archived)
  const archived = all.filter((project) => project.archived)
  // Коли архів спорожнів, вкладка зникає, тому повертаємося до активних робіт.
  const currentTab: Tab = archived.length === 0 ? 'active' : tab
  const shown = currentTab === 'active' ? active : archived

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold md:text-3xl">Мої роботи</h1>
          {projects.data && all.length > 0 && (
            <p className="mt-1 text-sm text-muted">
              {active.length} {plural(active.length, 'активна', 'активні', 'активних')}
              {archived.length > 0 && ` · ${archived.length} в архіві`}
            </p>
          )}
        </div>
        <Link to="/projects/new" className={buttonClass()}>
          <Plus size={16} aria-hidden="true" />
          Нова робота
        </Link>
      </div>

      {archived.length > 0 && (
        <div className="mt-6 inline-flex rounded-lg border bg-surface p-1" role="group" aria-label="Фільтр робіт">
          {(['active', 'archived'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={currentTab === value}
              onClick={() => setTab(value)}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
                currentTab === value ? 'bg-accent-soft text-accent' : 'text-muted hover:text-fg'
              }`}
            >
              {value === 'active' ? 'Активні' : 'Архів'}
            </button>
          ))}
        </div>
      )}

      <div className="mt-6">
        {projects.isPending && (
          <div className="grid gap-4 lg:grid-cols-2" role="status">
            <Skeleton className="h-40 rounded-2xl" />
            <Skeleton className="h-40 rounded-2xl" />
            <span className="sr-only">Завантаження робіт</span>
          </div>
        )}

        {projects.isError && <ErrorState error={projects.error} onRetry={() => projects.refetch()} />}

        {projects.data && all.length === 0 && (
          <div className="rounded-2xl border border-dashed px-6 py-12 text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-full bg-accent-soft text-accent">
              <RouteIcon size={22} aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-bold">Тут зʼявиться ваша перша робота</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
              Вкажіть тему й термін — структура з усіма обовʼязковими частинами створиться автоматично.
            </p>
            <Link to="/projects/new" className={buttonClass('primary', 'md', 'mt-5')}>
              Створити роботу
            </Link>
          </div>
        )}

        {projects.data && all.length > 0 && shown.length === 0 && (
          <p className="rounded-2xl border border-dashed px-6 py-10 text-center text-sm text-muted">
            Усі роботи в архіві. Створіть нову або поверніть одну з архіву.
          </p>
        )}

        {shown.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
            {shown.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
      </div>
    </>
  )
}
