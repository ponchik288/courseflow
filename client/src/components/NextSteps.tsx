import { ArrowRight, CircleAlert, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Advice } from '../api'
import { useInsights } from '../queries'
import { buttonClass } from './styles'
import { Card, ErrorState, Skeleton } from './ui'

const TONE_CLASS = { danger: 'text-danger', warning: 'text-warning', accent: 'text-accent' }

/** Порада веде або на сторінку роботи («tasks», «editor/…»), або на огляд із параметром («?edit=1»). */
function adviceHref(projectId: string, link: string): string {
  return link.startsWith('?') ? `/projects/${projectId}${link}` : `/projects/${projectId}/${link}`
}

function ToneIcon({ tone }: { tone: Advice['tone'] }) {
  const Icon = tone === 'danger' ? CircleAlert : tone === 'warning' ? TriangleAlert : ArrowRight
  return <Icon size={16} className={`mt-0.5 shrink-0 ${TONE_CLASS[tone]}`} aria-hidden="true" />
}

/**
 * Картка «Наступний крок»: головна порада рушія правил і до трьох наступних за важливістю.
 * Самі правила живуть на сервері (server/src/lib/advice.ts), тут лише показ.
 */
export function NextSteps({ projectId }: { projectId: string }) {
  const insights = useInsights(projectId)

  if (insights.isPending) return <Skeleton className="h-32 rounded-2xl" />
  if (insights.isError) return <ErrorState error={insights.error} onRetry={() => insights.refetch()} />

  const [first, ...rest] = insights.data.advice
  if (!first) return null

  return (
    <Card className="p-5">
      <p className="text-xs font-bold uppercase tracking-wider">
        <span className="marker">Наступний крок</span>
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h3 className={`text-lg font-bold leading-snug ${first.tone === 'danger' ? 'text-danger' : ''}`}>{first.title}</h3>
          <p className="mt-1 text-sm text-muted">{first.text}</p>
        </div>
        <Link to={adviceHref(projectId, first.link)} className={buttonClass('primary')}>
          {first.linkLabel}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>

      {rest.length > 0 && (
        <ul className="mt-4 divide-y border-t">
          {rest.slice(0, 3).map((advice) => (
            <li key={advice.code} className="flex items-start gap-3 pt-3 [&:not(:last-child)]:pb-3">
              <ToneIcon tone={advice.tone} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{advice.title}</p>
                <p className="text-xs text-muted">{advice.text}</p>
              </div>
              <Link
                to={adviceHref(projectId, advice.link)}
                className="shrink-0 py-0.5 text-sm font-semibold text-accent hover:underline"
              >
                {advice.linkLabel}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
