import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Pace } from '../api'
import { decimal, formatDate, shortDate } from '../format'

const HEIGHT = 240
const MARGIN = { top: 18, right: 18, bottom: 28, left: 42 }
const Y_TICKS = [0, 25, 50, 75, 100]
const DAY_MS = 86_400_000
/** Найменша відстань між підписами дат на осі. */
const X_TICK_GAP = 76

const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`)
const percent = (value: number) => `${decimal(value, Number.isInteger(value) ? 0 : 1)} %`

/** Ширина елемента: графік малюється в реальних пікселях, тому текст не масштабується разом із ним. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

function LineKey({ color, children }: { color: string; children: string }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="h-0.5 w-5 rounded-full" style={{ background: color }} />
      {children}
    </span>
  )
}

/**
 * Графік темпу «план і факт». Планова лінія — рівномірний рух від 0 % у день створення
 * роботи до 100 % у день здачі; фактична — готовність на кінець кожного дня.
 * Одна вісь значень (відсотки готовності), вісь часу — дні.
 */
export function PaceChart({ pace }: { pace: Pace }) {
  const [ref, width] = useWidth()
  /** Номер дня від створення роботи, на який наведено курсор або клавіатуру. */
  const [active, setActive] = useState<number | null>(null)

  const start = toTime(pace.start)
  const dayIndex = (day: string) => Math.round((toTime(day) - start) / DAY_MS)
  const todayIndex = dayIndex(pace.today)
  const span = pace.deadline ? dayIndex(pace.deadline) : null
  const total = Math.max(1, todayIndex, span ?? 0)
  const isoAt = (index: number) => new Date(start + index * DAY_MS).toISOString().slice(0, 10)

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right)
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom
  const x = (index: number) => MARGIN.left + (index / total) * plotWidth
  const y = (value: number) => MARGIN.top + (1 - value / 100) * plotHeight

  const plannedAt = (index: number): number | null => {
    if (span === null) return null
    return span <= 0 ? 100 : Math.min(100, (index / span) * 100)
  }
  const actualAt = (index: number): number | null => pace.actual[index]?.value ?? null

  const plannedPath =
    span === null ? '' : `M${x(0)},${y(plannedAt(0)!)} L${x(Math.max(0, span))},${y(100)} L${x(total)},${y(100)}`
  const actualPath = pace.actual.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index)},${y(point.value)}`).join(' ')
  const last = pace.actual.at(-1)

  // Підписи дат: рівномірно від початку, без накладання на останню дату.
  const step = Math.max(1, Math.ceil(total / Math.max(1, Math.floor(plotWidth / X_TICK_GAP))))
  const xTicks: number[] = []
  for (let index = 0; index < total; index += step) {
    if (x(total) - x(index) >= X_TICK_GAP) xTicks.push(index)
  }
  xTicks.push(total)

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const ratio = (event.clientX - box.left - MARGIN.left) / Math.max(1, plotWidth)
    setActive(Math.min(total, Math.max(0, Math.round(ratio * total))))
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 }
    if (event.key === 'Escape') setActive(null)
    if (!(event.key in moves)) return
    event.preventDefault()
    setActive((current) => Math.min(total, Math.max(0, (current ?? todayIndex) + moves[event.key])))
  }

  const activeActual = active === null ? null : actualAt(active)
  const activePlanned = active === null ? null : plannedAt(active)
  const summary = `Графік темпу. Готовність ${last ? percent(last.value) : '0 %'}${
    pace.expected === null ? '' : `, за рівномірним планом на сьогодні ${percent(pace.expected)}`
  }. Стрілки вліво та вправо показують значення за днями.`

  return (
    <div>
      {span !== null && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
          <LineKey color="var(--chart-fact)">Факт: готовність роботи</LineKey>
          <LineKey color="var(--chart-plan)">План: рівномірний темп до терміну</LineKey>
        </div>
      )}

      <div
        ref={ref}
        role="group"
        tabIndex={0}
        aria-label={summary}
        onKeyDown={onKeyDown}
        onFocus={() => setActive((current) => current ?? todayIndex)}
        onBlur={() => setActive(null)}
        className="relative mt-2 rounded-lg"
      >
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="presentation"
            className="block touch-pan-y"
            onPointerMove={onPointerMove}
            onPointerLeave={() => setActive(null)}
          >
            {Y_TICKS.map((tick) => (
              <g key={tick}>
                <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke="var(--border)" />
                <text
                  x={MARGIN.left - 8}
                  y={y(tick)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-muted text-[11px] tabular-nums"
                >
                  {tick} %
                </text>
              </g>
            ))}
            {xTicks.map((index) => (
              <text
                key={index}
                x={x(index)}
                y={HEIGHT - 8}
                textAnchor={index === total ? 'end' : index === 0 ? 'start' : 'middle'}
                className="fill-muted text-[11px] tabular-nums"
              >
                {shortDate(isoAt(index))}
              </text>
            ))}

            {/* Сьогоднішній день: тонка вертикаль, щоб було видно, де закінчується факт. */}
            <line
              x1={x(todayIndex)}
              x2={x(todayIndex)}
              y1={MARGIN.top - 4}
              y2={MARGIN.top + plotHeight}
              stroke="var(--muted)"
              strokeOpacity="0.45"
            />
            <text
              x={x(todayIndex)}
              y={MARGIN.top - 8}
              textAnchor={x(todayIndex) > width - 70 ? 'end' : x(todayIndex) < 70 ? 'start' : 'middle'}
              className="fill-muted text-[11px] font-semibold"
            >
              сьогодні
            </text>

            {plannedPath && (
              <path d={plannedPath} fill="none" stroke="var(--chart-plan)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            )}
            <path d={actualPath} fill="none" stroke="var(--chart-fact)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

            {last && (
              <>
                <circle cx={x(todayIndex)} cy={y(last.value)} r="5" fill="var(--chart-fact)" stroke="var(--surface)" strokeWidth="2" />
                {active === null && (
                  <text
                    x={x(todayIndex) + (x(todayIndex) > width - 80 ? -10 : 10)}
                    y={y(last.value)}
                    dy={last.value > 88 ? '1.4em' : '-0.7em'}
                    textAnchor={x(todayIndex) > width - 80 ? 'end' : 'start'}
                    className="fill-fg text-xs font-bold tabular-nums"
                  >
                    {percent(last.value)}
                  </text>
                )}
              </>
            )}

            {active !== null && (
              <g pointerEvents="none">
                <line x1={x(active)} x2={x(active)} y1={MARGIN.top} y2={MARGIN.top + plotHeight} stroke="var(--fg)" strokeOpacity="0.35" />
                {activePlanned !== null && (
                  <circle cx={x(active)} cy={y(activePlanned)} r="4.5" fill="var(--chart-plan)" stroke="var(--surface)" strokeWidth="2" />
                )}
                {activeActual !== null && (
                  <circle cx={x(active)} cy={y(activeActual)} r="4.5" fill="var(--chart-fact)" stroke="var(--surface)" strokeWidth="2" />
                )}
              </g>
            )}
          </svg>
        )}

        {active !== null && width > 0 && (
          <div
            role="status"
            className="pointer-events-none absolute top-6 z-10 min-w-36 rounded-lg border bg-surface px-3 py-2 text-xs shadow-card"
            style={
              x(active) > width / 2 ? { right: width - x(active) + 12 } : { left: x(active) + 12 }
            }
          >
            <p className="font-semibold">{formatDate(isoAt(active))}</p>
            <dl className="mt-1 space-y-0.5">
              {activeActual !== null && (
                <div className="flex items-center gap-2">
                  <span aria-hidden="true" className="h-0.5 w-3 rounded-full bg-[var(--chart-fact)]" />
                  <dd className="font-bold tabular-nums">{percent(activeActual)}</dd>
                  <dt className="text-muted">факт</dt>
                </div>
              )}
              {activePlanned !== null && (
                <div className="flex items-center gap-2">
                  <span aria-hidden="true" className="h-0.5 w-3 rounded-full bg-[var(--chart-plan)]" />
                  <dd className="font-bold tabular-nums">{percent(Math.round(activePlanned * 10) / 10)}</dd>
                  <dt className="text-muted">план</dt>
                </div>
              )}
            </dl>
          </div>
        )}
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-muted hover:text-fg">Дані графіка таблицею</summary>
        <div className="mt-2 max-h-64 overflow-y-auto rounded-lg border">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="sticky top-0 bg-sunken text-muted">
              <tr>
                <th scope="col" className="px-3 py-1.5 font-semibold">
                  День
                </th>
                <th scope="col" className="px-3 py-1.5 font-semibold">
                  Факт
                </th>
                {span !== null && (
                  <th scope="col" className="px-3 py-1.5 font-semibold">
                    План
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {Array.from({ length: total + 1 }, (_, index) => (
                <tr key={index}>
                  <th scope="row" className="px-3 py-1 font-medium">
                    {shortDate(isoAt(index))}
                  </th>
                  <td className="px-3 py-1">{actualAt(index) === null ? '—' : percent(actualAt(index)!)}</td>
                  {span !== null && <td className="px-3 py-1">{percent(Math.round(plannedAt(index)! * 10) / 10)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
