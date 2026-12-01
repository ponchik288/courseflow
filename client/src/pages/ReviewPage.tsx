import { CircleAlert, CircleCheck, Info, ListPlus, RefreshCw, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Finding, ReviewSummary, Severity } from '../api'
import { ProjectError, ProjectSkeleton } from '../components/ProjectState'
import { buttonClass } from '../components/styles'
import { Button, Card, ErrorText } from '../components/ui'
import { plural } from '../format'
import { useAddToGlossary, useReview } from '../queries'

const SEVERITY: Record<Severity, { icon: LucideIcon; className: string; label: string }> = {
  error: { icon: CircleAlert, className: 'text-danger', label: 'Помилка' },
  warning: { icon: TriangleAlert, className: 'text-warning', label: 'Попередження' },
  note: { icon: Info, className: 'text-muted', label: 'Примітка' },
}

const GROUPS: { id: Finding['group']; title: string }[] = [
  { id: 'structure', title: 'Структура й зміст' },
  { id: 'format', title: 'Рисунки, таблиці, лістинги' },
  { id: 'sources', title: 'Джерела й посилання' },
]

/** Зауваження веде на сторінку роботи, де його виправляють: «editor/…», «sources», «export». */
const findingHref = (projectId: string, link: string) => `/projects/${projectId}/${link}`

function Counter({ severity, count, words }: { severity: Severity; count: number; words: [string, string, string] }) {
  const { icon: Icon, className } = SEVERITY[severity]
  return (
    <div className="flex items-center gap-3 rounded-xl bg-sunken px-4 py-3">
      <Icon size={20} className={`shrink-0 ${count > 0 ? className : 'text-muted'}`} aria-hidden="true" />
      <div>
        <dd className="text-xl font-extrabold leading-6">{count}</dd>
        <dt className="text-xs text-muted">{plural(count, ...words)}</dt>
      </div>
    </div>
  )
}

function Verdict({ summary }: { summary: ReviewSummary }) {
  const total = summary.errors + summary.warnings + summary.notes
  if (summary.errors > 0) {
    return (
      <>
        <h2 className="text-lg font-bold">
          Перед експортом виправте {summary.errors} {plural(summary.errors, 'помилку', 'помилки', 'помилок')}
        </h2>
        <p className="mt-0.5 text-sm text-muted">Помилки — це те, без чого роботу не приймуть: порожні частини, підписи без назв.</p>
      </>
    )
  }
  if (total > 0) {
    return (
      <>
        <h2 className="text-lg font-bold">Помилок немає, роботу можна експортувати</h2>
        <p className="mt-0.5 text-sm text-muted">Попередження та примітки варто переглянути, але експортові вони не заважають.</p>
      </>
    )
  }
  return (
    <>
      <h2 className="text-lg font-bold">Зауважень немає</h2>
      <p className="mt-0.5 text-sm text-muted">Робота відповідає всім правилам, які перевіряє застосунок.</p>
    </>
  )
}

function FindingRow({ projectId, finding, action }: { projectId: string; finding: Finding; action?: ReactNode }) {
  const { icon: Icon, className, label } = SEVERITY[finding.severity]
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 py-3">
      <Icon size={17} className={`mt-0.5 shrink-0 ${className}`} role="img" aria-label={label} />
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm font-semibold [overflow-wrap:anywhere]">{finding.title}</p>
        <p className="mt-0.5 text-sm text-muted [overflow-wrap:anywhere]">{finding.text}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        {action}
        <Link to={findingHref(projectId, finding.link)} className="py-1 text-sm font-semibold text-accent hover:underline">
          {finding.linkLabel}
        </Link>
      </div>
    </li>
  )
}

export function ReviewPage() {
  const { id } = useParams()
  const review = useReview(id)
  const addToGlossary = useAddToGlossary(id)

  if (review.isPending) return <ProjectSkeleton />
  if (review.isError) return <ProjectError error={review.error} onRetry={() => review.refetch()} />

  const { findings, summary } = review.data

  return (
    <>
      <h1 className="text-2xl font-extrabold md:text-3xl">Перевірка готовності</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Автоматична перевірка за вимогами до курсової: структура, підписи рисунків, таблиць і лістингів, посилання та
        список джерел.
      </p>

      <Card className="mt-6 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 basis-72 items-start gap-3">
            {summary.errors === 0 && <CircleCheck size={24} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />}
            <div>
              <Verdict summary={summary} />
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="secondary" size="sm" disabled={review.isFetching} onClick={() => review.refetch()}>
              <RefreshCw size={15} className={review.isFetching ? 'animate-spin' : ''} aria-hidden="true" />
              Перевірити ще раз
            </Button>
            <Link to={`/projects/${id}/export`} className={buttonClass(summary.errors === 0 ? 'primary' : 'secondary', 'sm')}>
              До експорту
            </Link>
          </div>
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <Counter severity="error" count={summary.errors} words={['помилка', 'помилки', 'помилок']} />
          <Counter severity="warning" count={summary.warnings} words={['попередження', 'попередження', 'попереджень']} />
          <Counter severity="note" count={summary.notes} words={['примітка', 'примітки', 'приміток']} />
        </dl>
      </Card>

      <div className="mt-2">
        <ErrorText error={addToGlossary.error} />
      </div>

      {GROUPS.map(({ id: group, title }) => {
        const items = findings.filter((finding) => finding.group === group)
        if (items.length === 0) return null
        return (
          <section key={group} aria-labelledby={`review-${group}`} className="mt-8">
            <h2 id={`review-${group}`} className="text-lg font-bold">
              {title}
              <span className="ml-2 text-sm font-semibold text-muted">{items.length}</span>
            </h2>
            <Card className="mt-3 px-5 py-1">
              <ul className="divide-y">
                {items.map((finding, index) => (
                  <FindingRow
                    key={`${finding.code}-${finding.link}-${index}`}
                    projectId={id!}
                    finding={finding}
                    action={
                      finding.terms && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={addToGlossary.isPending}
                          onClick={() => addToGlossary.mutate(finding.terms!)}
                        >
                          <ListPlus size={15} aria-hidden="true" />
                          Додати до переліку
                        </Button>
                      )
                    }
                  />
                ))}
              </ul>
            </Card>
          </section>
        )
      })}
    </>
  )
}
