import { useState } from 'react'
import { useParams } from 'react-router-dom'
import type { OutlineNode } from '../api'
import { OutlineTree } from '../components/OutlineTree'
import { ProjectError, ProjectSkeleton } from '../components/ProjectState'
import { Card, ConfirmDialog, ErrorText, ProgressBar } from '../components/ui'
import { sectionLabel } from '../format'
import { useProject, useStructureMutations, useToggleSection } from '../queries'
import { formatPages, totalChars } from '../sections'

export function OutlinePage() {
  const { id } = useParams()
  const project = useProject(id)
  const toggle = useToggleSection(id)
  const { create, rename, remove, reorder } = useStructureMutations(id)
  const [deleteTarget, setDeleteTarget] = useState<OutlineNode | null>(null)

  if (project.isPending) return <ProjectSkeleton />
  if (project.isError) return <ProjectError error={project.error} onRetry={() => project.refetch()} />

  const data = project.data
  const error = toggle.error ?? create.error ?? rename.error ?? remove.error ?? reorder.error
  const volume = formatPages(totalChars(data.outline))

  return (
    <>
      <h1 className="text-2xl font-extrabold md:text-3xl">Структура роботи</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Обовʼязкові частини стоять у порядку з вимог до курсової. Розділи, підрозділи й додатки можна додавати,
        перейменовувати та перетягувати. Назва відкриває текст розділу.
      </p>

      <Card className="mt-6 p-2 sm:p-3">
        <div className="flex items-center gap-4 px-2 pb-3 pt-2">
          <div className="flex-1">
            <ProgressBar value={data.progress} label="Готовність роботи" />
          </div>
          <span className="shrink-0 text-sm font-bold tabular-nums">{data.progress}%</span>
        </div>
        <div className="flex justify-between border-t px-2 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-muted">
          <span>Частина роботи{volume && ` · обсяг ${volume}`}</span>
          <span>Вага</span>
        </div>
        {error && (
          <div className="px-2 py-2">
            <ErrorText error={error} />
          </div>
        )}
        <OutlineTree
          projectId={data.id}
          outline={data.outline}
          pendingToggleId={toggle.isPending ? toggle.variables?.id : undefined}
          onToggle={toggle.mutate}
          onCreate={create.mutate}
          onRename={(sectionId, title) => rename.mutate({ id: sectionId, title })}
          onDelete={setDeleteTarget}
          onReorder={reorder.mutate}
        />
      </Card>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Видалити розділ?"
        text={
          deleteTarget
            ? `«${sectionLabel(deleteTarget)}» буде видалено разом із текстом${
                deleteTarget.children.length > 0 ? ' і всіма підрозділами' : ''
              }. Повернути його не вдасться.`
            : ''
        }
        confirmLabel="Видалити"
        pending={remove.isPending}
        onConfirm={() => {
          if (deleteTarget) remove.mutate(deleteTarget.id)
          setDeleteTarget(null)
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </>
  )
}
