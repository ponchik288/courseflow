import { useParams, useSearchParams } from 'react-router-dom'
import { ProjectError, ProjectSkeleton } from '../components/ProjectState'
import { QuestionsTab } from '../defense/QuestionsTab'
import { RehearsalTab } from '../defense/RehearsalTab'
import { SlidesTab } from '../defense/SlidesTab'
import { useDefense, useDefenseMutations } from '../queries'

const TABS = [
  { id: 'slides', label: 'Слайди й доповідь' },
  { id: 'rehearsal', label: 'Репетиція' },
  { id: 'questions', label: 'Запитання комісії' },
] as const

type TabId = (typeof TABS)[number]['id']

export function DefensePage() {
  const { id } = useParams()
  const defense = useDefense(id)
  const mutations = useDefenseMutations(id)
  // Вкладка зберігається в адресі, щоб на неї можна було посилатися й повертатися кнопкою «Назад».
  const [searchParams, setSearchParams] = useSearchParams()
  const requested = searchParams.get('tab')
  const tab: TabId = TABS.some((item) => item.id === requested) ? (requested as TabId) : 'slides'

  if (defense.isPending) return <ProjectSkeleton />
  if (defense.isError) return <ProjectError error={defense.error} onRetry={() => defense.refetch()} />

  return (
    <>
      <h1 className="text-2xl font-extrabold md:text-3xl">Підготовка до захисту</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Комісія оцінює роботу за доповіддю: тут складається план слайдів із текстом виступу, проходить репетиція з
        таймером і готуються відповіді на запитання.
      </p>

      <div role="tablist" aria-label="Розділи підготовки до захисту" className="mt-6 inline-flex max-w-full flex-wrap rounded-lg border bg-surface p-1">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`defense-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls="defense-panel"
            onClick={() => setSearchParams(item.id === 'slides' ? {} : { tab: item.id })}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
              tab === item.id ? 'bg-accent-soft text-accent' : 'text-muted hover:text-fg'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="defense-panel" aria-labelledby={`defense-tab-${tab}`} className="mt-5">
        {tab === 'slides' && <SlidesTab defense={defense.data} mutations={mutations} />}
        {tab === 'rehearsal' && <RehearsalTab defense={defense.data} mutations={mutations} />}
        {tab === 'questions' && <QuestionsTab defense={defense.data} mutations={mutations} />}
      </div>
    </>
  )
}
