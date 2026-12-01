import { useParams } from 'react-router-dom'
import type { OutlineNode } from '../api'
import { ProjectError, ProjectSkeleton } from '../components/ProjectState'
import { Card, ErrorText, ProgressBar } from '../components/ui'
import { isAutoSection, sectionLabel } from '../format'
import { useProject, useToggleSection } from '../queries'

function OutlineRow({
  node,
  depth,
  pendingId,
  onToggle,
}: {
  node: OutlineNode
  depth: number
  /** Розділ, зміна якого ще зберігається: показуємо для нього вже новий стан. */
  pendingId: string | undefined
  onToggle: (node: OutlineNode) => void
}) {
  const label = sectionLabel(node)

  if (node.children.length > 0) {
    return (
      <li>
        <div className="flex items-center gap-3 px-3 py-2">
          <span className="min-w-0 flex-1 text-sm font-bold">{label}</span>
          <span className="shrink-0 text-xs font-semibold tabular-nums text-muted">готово {node.progress}%</span>
        </div>
        <ul className="ml-[19px] border-l pl-1.5">
          {node.children.map((child) => (
            <OutlineRow key={child.id} node={child} depth={depth + 1} pendingId={pendingId} onToggle={onToggle} />
          ))}
        </ul>
      </li>
    )
  }

  if (isAutoSection(node)) {
    return (
      <li className="flex items-center gap-3 px-3 py-2">
        <span className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-sm font-bold text-muted">{label}</span>
        <span className="shrink-0 text-xs text-muted">формується автоматично</span>
      </li>
    )
  }

  const checked = pendingId === node.id ? !node.completed : node.completed
  return (
    <li>
      <label className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-sunken">
        <input
          type="checkbox"
          className="size-4 shrink-0 accent-accent"
          checked={checked}
          onChange={() => onToggle(node)}
        />
        <span
          className={`min-w-0 flex-1 text-sm ${depth === 0 ? 'font-bold' : 'font-medium'} ${
            checked ? 'text-muted line-through' : ''
          }`}
        >
          {label}
        </span>
        <span className="shrink-0 text-xs tabular-nums text-muted">
          <span className="sr-only">вага </span>
          {node.weight}%
        </span>
      </label>
    </li>
  )
}

export function OutlinePage() {
  const { id } = useParams()
  const project = useProject(id)
  const toggle = useToggleSection(id)

  if (project.isPending) return <ProjectSkeleton />
  if (project.isError) return <ProjectError error={project.error} onRetry={() => project.refetch()} />

  const data = project.data
  const pendingId = toggle.isPending ? toggle.variables?.id : undefined

  return (
    <>
      <h1 className="text-2xl font-extrabold md:text-3xl">Структура роботи</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Обовʼязкові частини за вимогами до курсової. Позначайте завершені: готовність рахується за вагою кожної
        частини.
      </p>

      <Card className="mt-6 p-2 sm:p-3">
        <div className="flex items-center gap-4 px-3 pb-3 pt-2">
          <div className="flex-1">
            <ProgressBar value={data.progress} label="Готовність роботи" />
          </div>
          <span className="shrink-0 text-sm font-bold tabular-nums">{data.progress}%</span>
        </div>
        <div className="flex justify-between border-t px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-muted">
          <span>Частина роботи</span>
          <span>Вага</span>
        </div>
        {toggle.error && (
          <div className="px-3 py-2">
            <ErrorText error={toggle.error} />
          </div>
        )}
        <ul>
          {data.outline.map((node) => (
            <OutlineRow key={node.id} node={node} depth={0} pendingId={pendingId} onToggle={toggle.mutate} />
          ))}
        </ul>
      </Card>
    </>
  )
}
