import { Check } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { ProjectError, ProjectSkeleton } from '../components/ProjectState'
import { buttonClass, inputClass } from '../components/styles'
import { SectionEditor } from '../editor/SectionEditor'
import { sectionLabel } from '../format'
import { useProject } from '../queries'
import { flattenOutline, formatPages, hasText, totalChars, type FlatNode } from '../sections'

/** Список розділів поруч з аркушем: перехід між частинами роботи без повернення до структури. */
function SectionNav({ projectId, items, currentId, volume }: { projectId: string; items: FlatNode[]; currentId: string; volume: string }) {
  return (
    <nav
      aria-label="Розділи роботи"
      className="sticky top-20 hidden max-h-[calc(100dvh-6.5rem)] overflow-y-auto pr-1 xl:block"
    >
      <ul className="space-y-0.5">
        {items.map(({ node, depth }) => {
          const active = node.id === currentId
          return (
            <li key={node.id}>
              <Link
                to={`/projects/${projectId}/editor/${node.id}`}
                aria-current={active ? 'page' : undefined}
                style={{ paddingLeft: `${0.5 + (depth - 1) * 0.75}rem` }}
                className={`flex items-start gap-2 rounded-lg py-1.5 pr-2 text-sm transition-colors ${
                  active ? 'bg-accent-soft font-semibold text-fg' : 'text-muted hover:bg-sunken hover:text-fg'
                }`}
              >
                <span className="min-w-0 flex-1">{sectionLabel(node)}</span>
                {node.completed && node.children.length === 0 && (
                  <Check size={14} className="mt-0.5 shrink-0 text-success" aria-label="завершено" />
                )}
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 border-t px-2 pt-3 text-xs text-muted">
        {volume ? `Обсяг роботи ${volume}` : 'У роботі ще немає тексту'}
      </p>
    </nav>
  )
}

export function EditorPage() {
  const { id, sectionId } = useParams()
  const navigate = useNavigate()
  const project = useProject(id)

  if (project.isPending) return <ProjectSkeleton />
  if (project.isError) return <ProjectError error={project.error} onRetry={() => project.refetch()} />

  const data = project.data
  const items = flattenOutline(data.outline).filter(({ node }) => hasText(node))
  const base = `/projects/${data.id}/editor`

  // Без вибраного розділу відкриваємо перший незавершений: саме з нього логічно продовжити.
  if (!sectionId) {
    const next = items.find(({ node }) => node.children.length === 0 && !node.completed) ?? items[0]
    if (next) return <Navigate to={`${base}/${next.node.id}`} replace />
  }

  const current = items.find(({ node }) => node.id === sectionId)
  if (!current) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-2xl font-extrabold">Тут немає тексту для редагування</h1>
        <p className="mt-2 text-muted">
          Титульна сторінка, зміст і список джерел формуються автоматично. Оберіть інший розділ у структурі.
        </p>
        <Link to={`/projects/${data.id}/outline`} className={buttonClass('secondary', 'md', 'mt-6')}>
          До структури
        </Link>
      </div>
    )
  }

  return (
    <div className="grid gap-x-8 gap-y-4 xl:grid-cols-[15rem_minmax(0,1fr)]">
      <SectionNav
        projectId={data.id}
        items={items}
        currentId={current.node.id}
        volume={formatPages(totalChars(data.outline))}
      />
      {/* На вужчих екранах список розділів замінює звичайний випадний перелік. */}
      <label className="block xl:hidden">
        <span className="text-sm font-semibold">Розділ</span>
        <select
          value={current.node.id}
          onChange={(event) => navigate(`${base}/${event.target.value}`)}
          className={`mt-1.5 ${inputClass}`}
        >
          {items.map(({ node, depth }) => (
            <option key={node.id} value={node.id}>
              {'\u00a0\u00a0'.repeat(depth - 1)}
              {sectionLabel(node)}
            </option>
          ))}
        </select>
      </label>
      {/* key створює новий редактор для кожного розділу: так текст одного розділу не потрапить в інший. */}
      <SectionEditor key={current.node.id} projectId={data.id} node={current.node} />
    </div>
  )
}
