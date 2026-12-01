import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api, daysLeft, PROJECT_TYPES, type ProjectSummary } from '../api'
import { Card, ErrorText, ProgressBar } from '../components/ui'

export function Dashboard() {
  const projects = useQuery({
    queryKey: ['projects'],
    queryFn: async () => (await api<{ projects: ProjectSummary[] }>('/projects')).projects,
  })

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Мої роботи</h1>
        <Link
          to="/projects/new"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Нова робота
        </Link>
      </div>

      <div className="mt-6 space-y-3">
        {projects.isPending && <p className="text-slate-500">Завантаження…</p>}
        <ErrorText error={projects.error} />
        {projects.data?.length === 0 && (
          <Card>
            <p className="text-slate-500">
              Тут зʼявляться ваші роботи. Створіть першу, щоб отримати готову структуру.
            </p>
          </Card>
        )}
        {projects.data?.map((project) => (
          <Link key={project.id} to={`/projects/${project.id}`} className="block">
            <Card className="transition hover:border-indigo-400">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">
                    {[PROJECT_TYPES[project.type], daysLeft(project.deadline)].filter(Boolean).join(' · ')}
                  </div>
                  <div className="mt-1 font-medium">{project.topic}</div>
                </div>
                <div className="text-lg font-semibold tabular-nums">{project.progress}%</div>
              </div>
              <div className="mt-3">
                <ProgressBar value={project.progress} />
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </>
  )
}
