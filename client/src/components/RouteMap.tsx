import { Link } from 'react-router-dom'
import { STAGES } from '../stages'
import { Badge } from './ui'

/**
 * Схема маршруту на огляді роботи: станції-етапи, зʼєднані лінією.
 * На широкому екрані лінія горизонтальна, на вузькому — вертикальна.
 */
export function RouteMap({ projectId }: { projectId: string }) {
  return (
    <ol className="grid gap-y-1 lg:grid-cols-6">
      {STAGES.map((stage, index) => (
        <li key={stage.path} className="relative">
          {index < STAGES.length - 1 && (
            <span
              aria-hidden="true"
              className="absolute bg-border max-lg:left-[27.5px] max-lg:top-[50px] max-lg:h-[calc(100%-44px)] max-lg:w-px lg:left-[calc(50%+24px)] lg:top-7 lg:h-px lg:w-[calc(100%-48px)]"
            />
          )}
          <Link
            to={`/projects/${projectId}/${stage.path}`}
            className="group flex h-full items-center gap-3 rounded-xl p-2 transition-colors hover:bg-sunken lg:flex-col lg:gap-2 lg:text-center"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-full border bg-surface text-muted transition-colors group-hover:border-accent group-hover:text-accent">
              <stage.icon size={18} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 lg:flex-none">
              <span className="block text-sm font-bold">
                <span className="text-muted">{index + 1}.</span> {stage.title}
              </span>
              <span className="mt-0.5 block text-xs text-muted">{stage.hint}</span>
            </span>
            {!stage.ready && <Badge>скоро</Badge>}
          </Link>
        </li>
      ))}
    </ol>
  )
}
