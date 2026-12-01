import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { api, daysLeft, PROJECT_TYPES, type OutlineNode, type ProjectDetails } from '../api'
import { Card, ErrorText, ProgressBar } from '../components/ui'

export function ProjectPage() {
  const { id } = useParams()
  const queryClient = useQueryClient()
  const project = useQuery({
    queryKey: ['projects', id],
    queryFn: async () => (await api<{ project: ProjectDetails }>(`/projects/${id}`)).project,
  })
  const toggle = useMutation({
    mutationFn: (section: OutlineNode) =>
      api(`/projects/${id}/sections/${section.id}`, {
        method: 'PATCH',
        body: { completed: !section.completed },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects'] }),
  })

  if (project.isPending) return <p className="text-slate-500">Завантаження…</p>
  if (project.isError) return <ErrorText error={project.error} />

  const data = project.data
  const leaves = data.outline.flatMap((node) => (node.children.length ? node.children : [node]))
  const meta = [PROJECT_TYPES[data.type], data.university, data.faculty, data.supervisor].filter(Boolean)

  function row(node: OutlineNode, nested: boolean) {
    const label = node.number ? `${nested ? '' : 'Розділ '}${node.number}. ${node.title}` : node.title
    if (node.children.length > 0) {
      return (
        <li key={node.id}>
          <div className="py-2 font-medium">{label}</div>
          <ul className="ml-6">{node.children.map((child) => row(child, true))}</ul>
        </li>
      )
    }
    return (
      <li key={node.id}>
        <label className="flex cursor-pointer items-center gap-3 py-2">
          <input
            type="checkbox"
            className="size-4 accent-indigo-600"
            checked={node.completed}
            onChange={() => toggle.mutate(node)}
          />
          <span
            className={`flex-1 ${nested ? '' : 'font-medium'} ${node.completed ? 'text-slate-400 line-through' : ''}`}
          >
            {label}
          </span>
          <span className="text-xs text-slate-500 tabular-nums">{node.weight}%</span>
        </label>
      </li>
    )
  }

  return (
    <>
      <div className="text-sm text-slate-500">{meta.join(' · ')}</div>
      <h1 className="mt-1 text-2xl font-semibold">{data.topic}</h1>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Card>
          <div className="text-sm text-slate-500">Готовність</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{data.progress}%</div>
        </Card>
        <Card>
          <div className="text-sm text-slate-500">Розділи</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {leaves.filter((s) => s.completed).length} / {leaves.length}
          </div>
        </Card>
        <Card>
          <div className="text-sm text-slate-500">Термін</div>
          <div className="mt-1 text-2xl font-semibold">
            {data.deadline ? new Date(data.deadline).toLocaleDateString('uk-UA') : 'не задано'}
          </div>
          <div className="text-xs text-slate-500">{daysLeft(data.deadline)}</div>
        </Card>
      </div>

      <Card className="mt-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Структура роботи</h2>
          <span className="text-sm text-slate-500">позначайте завершені розділи</span>
        </div>
        <div className="mt-3">
          <ProgressBar value={data.progress} />
        </div>
        <ErrorText error={toggle.error} />
        <ul className="mt-3 text-sm">{data.outline.map((node) => row(node, false))}</ul>
      </Card>
    </>
  )
}
