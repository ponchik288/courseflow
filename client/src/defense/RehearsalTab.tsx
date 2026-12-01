import { ChevronLeft, ChevronRight, Flag, Pause, Play, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Defense } from '../api'
import { Badge, Button, Card, ErrorText } from '../components/ui'
import { formatDateTime } from '../format'
import type { useDefenseMutations } from '../queries'
import { formatClock, formatDuration } from '../speech'

type Mutations = ReturnType<typeof useDefenseMutations>
type Phase = 'idle' | 'running' | 'paused' | 'done'

/** Частка ліміту, після якої таймер попереджає, що час закінчується. */
const WARNING_SHARE = 0.9

function verdict(seconds: number, limit: number): { label: string; tone: 'success' | 'danger' } {
  const over = seconds - limit
  return over > 0
    ? { label: `довше на ${formatDuration(over)}`, tone: 'danger' }
    : { label: `у межах ліміту, запас ${formatDuration(-over)}`, tone: 'success' }
}

function History({ defense }: { defense: Defense }) {
  if (defense.rehearsals.length === 0) return null
  return (
    <section aria-labelledby="rehearsal-history" className="mt-8">
      <h2 id="rehearsal-history" className="text-lg font-bold">
        Попередні репетиції
      </h2>
      <Card className="mt-3 px-5 py-1">
        <ol className="divide-y">
          {defense.rehearsals.map((rehearsal) => {
            const result = verdict(rehearsal.seconds, rehearsal.limitSeconds)
            return (
              <li key={rehearsal.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
                <span className="w-24 shrink-0 font-bold tabular-nums">{formatDuration(rehearsal.seconds)}</span>
                <Badge tone={result.tone}>{result.label}</Badge>
                <span className="ml-auto text-xs text-muted">{formatDateTime(rehearsal.createdAt)}</span>
              </li>
            )
          })}
        </ol>
      </Card>
    </section>
  )
}

/**
 * Репетиція доповіді з таймером. Показує слайд і текст до нього, рахує загальний час
 * і час на кожному слайді, а наприкінці порівнює їх із планом і зберігає результат.
 */
export function RehearsalTab({ defense, mutations }: { defense: Defense; mutations: Mutations }) {
  const { slides } = defense
  const limit = defense.minutes * 60
  const [phase, setPhase] = useState<Phase>('idle')
  const [index, setIndex] = useState(0)
  /** Секунди, проведені на кожному слайді. */
  const [times, setTimes] = useState<number[]>([])
  // Таймер читає номер слайда з ref, щоб не перезапускатися під час кожного переходу.
  const indexRef = useRef(0)

  const total = times.reduce((sum, value) => sum + value, 0)
  const { mutate: saveRehearsal } = mutations.saveRehearsal

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.min(slides.length - 1, Math.max(0, next))
      indexRef.current = clamped
      setIndex(clamped)
    },
    [slides.length],
  )

  const finish = useCallback(() => {
    setPhase('done')
    if (total >= 1) saveRehearsal(Math.round(total))
  }, [saveRehearsal, total])

  function start() {
    setTimes(slides.map(() => 0))
    goTo(0)
    setPhase('running')
  }

  // Час рахується з різниці позначок, а не з кількості спрацьовувань таймера:
  // у неактивній вкладці браузер уповільнює таймери, але показ лишається точним.
  useEffect(() => {
    if (phase !== 'running') return
    let last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      const delta = (now - last) / 1000
      last = now
      setTimes((current) => current.map((value, slide) => (slide === indexRef.current ? value + delta : value)))
    }, 200)
    return () => clearInterval(timer)
  }, [phase])

  useEffect(() => {
    if (phase !== 'running' && phase !== 'paused') return
    function onKeyDown(event: KeyboardEvent) {
      if (event.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'BUTTON'].includes(event.target.tagName)) return
      if (['ArrowRight', 'PageDown', ' '].includes(event.key)) {
        event.preventDefault()
        goTo(indexRef.current + 1)
      } else if (['ArrowLeft', 'PageUp'].includes(event.key)) {
        event.preventDefault()
        goTo(indexRef.current - 1)
      } else if (event.code === 'KeyP') {
        setPhase((current) => (current === 'running' ? 'paused' : 'running'))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, goTo])

  if (slides.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed px-6 py-10 text-center">
        <h2 className="font-bold">Спершу потрібен план слайдів</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">
          Репетиція показує слайди по черзі разом із текстом доповіді. Створіть план на вкладці «Слайди й доповідь».
        </p>
      </div>
    )
  }

  if (phase === 'idle') {
    const planned = slides.reduce((sum, slide) => sum + slide.seconds, 0)
    return (
      <>
        <Card className="p-5">
          <h2 className="text-lg font-bold">Репетиція з таймером</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Читайте доповідь уголос і перемикайте слайди, як на захисті. Таймер покаже, чи вкладаєтеся ви у{' '}
            {formatDuration(limit)}, і на яких слайдах затримуєтеся довше, ніж планували.
          </p>
          <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <div>
              <dt className="text-xs text-muted">За текстом доповіді</dt>
              <dd className="font-bold">≈ {formatDuration(planned)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Відведено</dt>
              <dd className="font-bold">{formatDuration(limit)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Клавіші</dt>
              <dd>→ або пробіл — далі, ← — назад, P — пауза</dd>
            </div>
          </dl>
          <Button className="mt-5" onClick={start}>
            <Play size={16} aria-hidden="true" />
            Почати репетицію
          </Button>
        </Card>
        <History defense={defense} />
      </>
    )
  }

  if (phase === 'done') {
    const result = verdict(total, limit)
    return (
      <>
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-muted">Репетицію завершено</h2>
              <p className="mt-0.5 text-3xl font-extrabold tabular-nums">{formatDuration(total)}</p>
              <div className="mt-2">
                <Badge tone={result.tone}>{result.label}</Badge>
              </div>
            </div>
            <Button variant="secondary" onClick={start}>
              <RotateCcw size={16} aria-hidden="true" />
              Ще раз
            </Button>
          </div>
          <ErrorText error={mutations.saveRehearsal.error} />

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[28rem] text-left text-sm tabular-nums">
              <thead className="text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th scope="col" className="pb-2 font-semibold">
                    Слайд
                  </th>
                  <th scope="col" className="pb-2 text-right font-semibold">
                    За планом
                  </th>
                  <th scope="col" className="pb-2 text-right font-semibold">
                    Насправді
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {slides.map((slide, slideIndex) => {
                  const actual = times[slideIndex] ?? 0
                  // Помітне відхилення: слайд зайняв на третину більше часу, ніж планувалося.
                  const slow = slide.seconds > 0 && actual > slide.seconds * 1.3
                  return (
                    <tr key={slide.id}>
                      <th scope="row" className="py-2 pr-3 font-medium">
                        {slideIndex + 1}. {slide.title}
                      </th>
                      <td className="py-2 text-right text-muted">{slide.seconds > 0 ? formatDuration(slide.seconds) : '—'}</td>
                      <td className={`py-2 text-right font-semibold ${slow ? 'text-danger' : ''}`}>
                        {formatDuration(actual)}
                        {slow && <span className="sr-only"> — довше, ніж за планом</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <History defense={defense} />
      </>
    )
  }

  const slide = slides[index]
  const onSlide = times[index] ?? 0
  const share = total / limit
  let clockClass = ''
  if (share >= 1) clockClass = 'text-danger'
  else if (share >= WARNING_SHARE) clockClass = 'text-warning'

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            {phase === 'paused' ? 'Пауза' : 'Іде репетиція'}
          </p>
          <p role="timer" aria-live="off" className={`text-5xl font-extrabold tabular-nums ${clockClass}`}>
            {formatClock(total)}
            <span className="ml-2 text-xl font-bold text-muted">/ {formatClock(limit)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setPhase(phase === 'running' ? 'paused' : 'running')}>
            {phase === 'running' ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
            {phase === 'running' ? 'Пауза' : 'Продовжити'}
          </Button>
          <Button onClick={finish}>
            <Flag size={16} aria-hidden="true" />
            Завершити
          </Button>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Використано відведеного часу"
        aria-valuenow={Math.min(100, Math.round(share * 100))}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-3 h-2 overflow-hidden rounded-full bg-sunken"
      >
        <div
          className={`h-full rounded-full ${share >= 1 ? 'bg-danger' : 'bg-accent'}`}
          style={{ width: `${Math.min(100, share * 100)}%` }}
        />
      </div>
      {share >= 1 && <p className="mt-2 text-sm font-semibold text-danger">Відведений час вичерпано.</p>}

      <div className="mt-6 border-t pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-muted">
            Слайд {index + 1} з {slides.length}
          </p>
          <p className="text-xs tabular-nums text-muted">
            на цьому слайді {formatDuration(onSlide)}
            {slide.seconds > 0 && ` · за планом ≈ ${formatDuration(slide.seconds)}`}
          </p>
        </div>
        <h2 className="mt-1 text-2xl font-extrabold">{slide.title}</h2>
        {slide.content && (
          <p className="mt-3 whitespace-pre-wrap rounded-xl bg-sunken px-4 py-3 text-sm text-muted">{slide.content}</p>
        )}
        <p className="mt-4 max-w-3xl whitespace-pre-wrap text-lg leading-8">
          {slide.speech || <span className="text-muted">Тексту доповіді до цього слайда ще немає.</span>}
        </p>
      </div>

      <div className="mt-6 flex justify-between gap-2 border-t pt-4">
        <Button variant="secondary" disabled={index === 0} onClick={() => goTo(index - 1)}>
          <ChevronLeft size={16} aria-hidden="true" />
          Назад
        </Button>
        {index === slides.length - 1 ? (
          <Button onClick={finish}>
            <Flag size={16} aria-hidden="true" />
            Завершити
          </Button>
        ) : (
          <Button onClick={() => goTo(index + 1)}>
            Далі
            <ChevronRight size={16} aria-hidden="true" />
          </Button>
        )}
      </div>
    </Card>
  )
}
