import { Scale } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import type { OutlineNode } from '../api'
import { OutlineTree } from '../components/OutlineTree'
import { ProjectSettings } from '../components/ProjectSettings'
import { ProjectError, ProjectSkeleton } from '../components/ProjectState'
import { Button, Card, ConfirmDialog, ErrorText, ProgressBar } from '../components/ui'
import { decimal, flattenLeaves, sectionLabel } from '../format'
import { useProject, useSetWeight, useStructureMutations, useToggleSection } from '../queries'
import { CHARS_PER_PAGE, totalChars } from '../sections'

export function OutlinePage() {
  const { id } = useParams()
  const project = useProject(id)
  const toggle = useToggleSection(id)
  const { create, rename, remove, reorder } = useStructureMutations(id)
  const setWeight = useSetWeight(id)
  const [deleteTarget, setDeleteTarget] = useState<OutlineNode | null>(null)
  const [editWeights, setEditWeights] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  if (project.isPending) return <ProjectSkeleton />
  if (project.isError) return <ProjectError error={project.error} onRetry={() => project.refetch()} />

  const data = project.data
  const error = toggle.error ?? create.error ?? rename.error ?? remove.error ?? reorder.error ?? setWeight.error
  const pages = decimal(totalChars(data.outline) / CHARS_PER_PAGE)
  const weightSum = flattenLeaves(data.outline).reduce((sum, leaf) => sum + leaf.weight, 0)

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
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-2 py-2.5 text-sm">
          <p className="text-muted">
            Написано{' '}
            <span className="font-semibold tabular-nums text-fg">
              ≈ {pages} з {data.targetPages} стор.
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="ml-2 font-semibold text-accent hover:underline"
            >
              змінити ціль
            </button>
          </p>
          <Button
            variant={editWeights ? 'primary' : 'secondary'}
            size="sm"
            aria-pressed={editWeights}
            onClick={() => setEditWeights((value) => !value)}
          >
            <Scale size={15} aria-hidden="true" />
            {editWeights ? 'Готово' : 'Налаштувати ваги'}
          </Button>
        </div>
        {editWeights && (
          <p className="px-2 pb-3 text-xs text-muted">
            Вага — це частка розділу в готовності роботи та в цільовому обсязі: вага розділу, поділена на суму ваг усіх
            частин. Зараз сума ваг дорівнює {weightSum}.
          </p>
        )}
        <div className="flex justify-between border-t px-2 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-muted">
          <span>Частина роботи</span>
          <span className="flex gap-2">
            <span className="hidden w-32 text-right sm:block">Обсяг</span>
            <span className="w-16 pr-1 text-right">{editWeights ? 'Вага' : 'Готово'}</span>
          </span>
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
          editWeights={editWeights}
          onWeight={(sectionId, weight) => setWeight.mutate({ id: sectionId, weight })}
        />
      </Card>

      <ProjectSettings open={settingsOpen} project={data} onClose={() => setSettingsOpen(false)} />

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
