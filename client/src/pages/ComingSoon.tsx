import { ListChecks } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { buttonClass } from '../components/styles'
import { projectPageTitle, STAGES } from '../stages'
import { NotFound } from './NotFound'

/** Заглушка для етапів маршруту, сторінки яких ще не реалізовані. */
export function ComingSoon() {
  const { id, section } = useParams()
  const title = projectPageTitle(section)
  if (!title) return <NotFound />

  const stage = STAGES.find((item) => item.path === section)
  const Icon = stage?.icon ?? ListChecks

  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <div className="mx-auto grid size-14 place-items-center rounded-full bg-accent-soft text-accent">
        <Icon size={24} aria-hidden="true" />
      </div>
      <h1 className="mt-5 text-2xl font-extrabold">{title}</h1>
      <p className="mt-2 text-muted">
        {stage ? `${stage.hint}. ` : ''}
        Цей етап зʼявиться в одному з наступних оновлень.
      </p>
      <Link to={`/projects/${id}`} className={buttonClass('secondary', 'md', 'mt-6')}>
        До огляду роботи
      </Link>
    </div>
  )
}
