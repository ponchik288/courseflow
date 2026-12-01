import { describe, expect, it } from 'vitest'
import { buildAdvice, type AdviceInput, type AdviceLeaf, type AdviceTask } from './advice'
import { addDays, diffDays, isoDay, localDay, utcDay } from './days'
import { buildPace } from './pace'
import { buildPlan, schedule, type PlanLeaf } from './plan'
import { plural } from './text'

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`)

describe('календарні дні', () => {
  it('рахує різницю та зсув у днях', () => {
    expect(diffDays(day('2026-12-01'), day('2026-12-14'))).toBe(13)
    expect(diffDays(day('2026-12-14'), day('2026-12-01'))).toBe(-13)
    expect(isoDay(addDays(day('2026-12-30'), 3))).toBe('2027-01-02')
  })

  it('бере календарний день за місцевим часом, а день терміну — за UTC', () => {
    const lateEvening = new Date(2026, 11, 1, 23, 30)
    expect(isoDay(localDay(lateEvening))).toBe('2026-12-01')
    expect(isoDay(utcDay(new Date('2026-12-14T00:00:00.000Z')))).toBe('2026-12-14')
  })
})

describe('buildPlan', () => {
  const leaf = (over: Partial<PlanLeaf> & { id: string }): PlanLeaf => ({
    kind: 'SUBSECTION',
    group: 'CHAPTER',
    label: over.id,
    weight: 5,
    completed: false,
    ...over,
  })

  const leaves = [
    leaf({ id: 'title', kind: 'TITLE_PAGE', group: 'TITLE_PAGE' }),
    leaf({ id: 'abstract', kind: 'ABSTRACT', group: 'ABSTRACT', label: 'Анотація' }),
    leaf({ id: 'contents', kind: 'CONTENTS', group: 'CONTENTS' }),
    leaf({ id: 'intro', kind: 'INTRO', group: 'INTRO', label: 'Вступ' }),
    leaf({ id: '1.1', label: '1.1 Вхідні дані' }),
    leaf({ id: '1.2', label: '1.2 Аналоги', completed: true }),
    leaf({ id: '2.1', label: '2.1 Предметна область' }),
    leaf({ id: 'end', kind: 'CONCLUSION', group: 'CONCLUSION', label: 'Висновки' }),
    leaf({ id: 'sources', kind: 'SOURCES', group: 'SOURCES' }),
    leaf({ id: 'app', kind: 'SUBSECTION', group: 'APPENDIX', label: 'А.1 Запуск' }),
  ]

  it('ставить основні розділи першими, а вступ та анотацію — після них', () => {
    const steps = buildPlan(leaves)
    expect(steps.filter((step) => step.sectionId).map((step) => step.sectionId)).toEqual([
      '1.1',
      '2.1',
      'app',
      'end',
      'intro',
      'sources',
      'abstract',
      'title',
    ])
  })

  it('пропускає завершені частини та зміст і додає завершальні кроки', () => {
    const steps = buildPlan(leaves)
    expect(steps.some((step) => step.sectionId === '1.2' || step.sectionId === 'contents')).toBe(false)
    expect(steps.filter((step) => !step.sectionId).map((step) => step.title)).toEqual([
      'Перевірити оформлення та експортувати документ',
      'Підготувати презентацію й текст доповіді',
      'Відрепетирувати доповідь із таймером',
    ])
  })

  it('називає кроки за дією', () => {
    const titles = buildPlan(leaves).map((step) => step.title)
    expect(titles).toContain('Написати: 1.1 Вхідні дані')
    expect(titles).toContain('Заповнити титульну сторінку')
    expect(titles).toContain('Звірити список використаних джерел')
  })
})

describe('schedule', () => {
  const start = day('2026-12-01')
  const deadline = day('2026-12-11')

  it('ділить дні пропорційно до ваг і закінчує в день терміну', () => {
    const dates = schedule([10, 30, 60], start, deadline).map(isoDay)
    expect(dates).toEqual(['2026-12-02', '2026-12-05', '2026-12-11'])
  })

  it('дає крокам із нульовою вагою мінімальну частку', () => {
    const dates = schedule([0, 0, 8], start, deadline).map(isoDay)
    expect(dates).toEqual(['2026-12-02', '2026-12-03', '2026-12-11'])
  })

  it('не повертає дат, що спадають, і не виходить за термін', () => {
    const dates = schedule([1, 1, 1, 1, 1, 1, 1], start, day('2026-12-03'))
    for (let index = 1; index < dates.length; index += 1) {
      expect(dates[index].getTime()).toBeGreaterThanOrEqual(dates[index - 1].getTime())
    }
    expect(isoDay(dates.at(-1)!)).toBe('2026-12-03')
  })

  it('ставить усе на сьогодні, якщо термін сьогодні', () => {
    expect(schedule([5, 5], start, start).map(isoDay)).toEqual(['2026-12-01', '2026-12-01'])
  })
})

describe('buildPace', () => {
  const base = {
    start: day('2026-12-01'),
    deadline: day('2026-12-11'),
    today: day('2026-12-06'),
    progress: 30,
    log: [
      { day: day('2026-12-01'), progress: 0 },
      { day: day('2026-12-03'), progress: 20 },
    ],
    totalChars: 18_000,
    targetPages: 30,
  }

  it('будує планову лінію від створення роботи до терміну', () => {
    const pace = buildPace(base)
    expect(pace.planned).toEqual([
      { day: '2026-12-01', value: 0 },
      { day: '2026-12-11', value: 100 },
    ])
    expect(pace.expected).toBe(50)
    expect(pace.daysLeft).toBe(5)
  })

  it('заповнює дні без змін останнім відомим значенням', () => {
    const pace = buildPace(base)
    expect(pace.actual.map((point) => point.value)).toEqual([0, 0, 20, 20, 20, 30])
    expect(pace.actual.at(-1)).toEqual({ day: '2026-12-06', value: 30 })
  })

  it('рахує відставання як різницю між сьогоднішнім днем і днем, коли план досягає нинішньої готовності', () => {
    // 30 % за планом мало бути на третій день, а минуло пʼять.
    expect(buildPace(base).lagDays).toBe(2)
    expect(buildPace({ ...base, progress: 80 }).lagDays).toBe(-3)
    expect(buildPace({ ...base, progress: 50 }).lagDays).toBe(0)
  })

  it('рахує, скільки сторінок на день лишилося писати', () => {
    // Написано 10 сторінок із 30, до терміну 5 днів.
    expect(buildPace(base).pagesPerDay).toBe(4)
    expect(buildPace({ ...base, totalChars: 90_000 }).pagesPerDay).toBe(0)
  })

  it('без терміну показує лише фактичну готовність', () => {
    const pace = buildPace({ ...base, deadline: null })
    expect(pace.planned).toEqual([])
    expect(pace.lagDays).toBeNull()
    expect(pace.pagesPerDay).toBeNull()
    expect(pace.actual).toHaveLength(6)
  })

  it('після терміну продовжує рахувати відставання', () => {
    const pace = buildPace({ ...base, today: day('2026-12-13'), progress: 50 })
    expect(pace.expected).toBe(100)
    expect(pace.daysLeft).toBe(-2)
    expect(pace.lagDays).toBe(7)
    expect(pace.pagesPerDay).toBeNull()
  })

  it('не вважає відставанням завершену роботу', () => {
    expect(buildPace({ ...base, progress: 100 }).lagDays).toBe(-5)
    expect(buildPace({ ...base, today: day('2026-12-13'), progress: 100 }).lagDays).toBe(0)
  })
})

describe('buildAdvice', () => {
  const leaf = (over: Partial<AdviceLeaf> & { id: string }): AdviceLeaf => ({
    kind: 'SUBSECTION',
    group: 'CHAPTER',
    label: over.id,
    completed: false,
    charCount: 0,
    targetChars: 5400,
    ...over,
  })
  const task = (over: Partial<AdviceTask> & { title: string }): AdviceTask => ({
    dueDate: null,
    done: false,
    planned: true,
    sectionId: null,
    sectionKind: null,
    ...over,
  })
  const state = (over: Partial<AdviceInput> = {}): AdviceInput => ({
    today: day('2026-12-05'),
    deadline: day('2026-12-14'),
    progress: 20,
    leaves: [
      leaf({ id: 'intro', kind: 'INTRO', group: 'INTRO', label: 'Вступ' }),
      leaf({ id: 's11', label: '1.1 Вхідні дані' }),
    ],
    sources: { total: 3, uncited: 0 },
    tasks: [task({ title: 'Написати: 1.1 Вхідні дані', sectionId: 's11', sectionKind: 'SUBSECTION', dueDate: day('2026-12-07') })],
    lagDays: 0,
    pagesPerDay: 2,
    ...over,
  })
  const codes = (input: AdviceInput) => buildAdvice(input).map((advice) => advice.code)

  it('першою радить наступний крок плану з посиланням на розділ', () => {
    const [first] = buildAdvice(state())
    expect(first.code).toBe('next-plan-step')
    expect(first.title).toBe('Написати: 1.1 Вхідні дані')
    expect(first.text).toContain('7 грудня')
    expect(first.text).toContain('Написано ≈ 0,0 з 3,0 стор.')
    expect(first.link).toBe('editor/s11')
  })

  it('без терміну просить його вказати', () => {
    expect(codes(state({ deadline: null, tasks: [] }))[0]).toBe('deadline-missing')
  })

  it('після терміну ставить це на перше місце', () => {
    const [first] = buildAdvice(state({ today: day('2026-12-20') }))
    expect(first.code).toBe('deadline-passed')
    expect(first.tone).toBe('danger')
  })

  it('пропонує скласти план, якщо термін є, а плану немає', () => {
    const result = buildAdvice(state({ tasks: [] }))
    expect(result[0].code).toBe('plan-missing')
    // Без плану наступним кроком стає перший незавершений підрозділ основної частини, а не вступ.
    expect(result.find((advice) => advice.code === 'continue-writing')?.title).toBe('Пишіть далі: 1.1 Вхідні дані')
  })

  it('показує найдавніший прострочений крок і кількість інших', () => {
    const [first] = buildAdvice(
      state({
        tasks: [
          task({ title: 'Крок А', dueDate: day('2026-12-04') }),
          task({ title: 'Крок Б', dueDate: day('2026-12-02') }),
          task({ title: 'Крок В', dueDate: day('2026-12-03'), done: true }),
        ],
      }),
    )
    expect(first.code).toBe('task-overdue')
    expect(first.title).toBe('Прострочено: Крок Б')
    expect(first.text).toContain('2 грудня')
    expect(first.text).toContain('ще 1 крок')
  })

  it('крок із терміном сьогодні ще не прострочений', () => {
    expect(codes(state({ tasks: [task({ title: 'Крок', dueDate: day('2026-12-05') })] }))).not.toContain('task-overdue')
  })

  it('радить позначити завершеним розділ, який набрав цільовий обсяг', () => {
    const [first] = buildAdvice(state({ leaves: [leaf({ id: 'intro', label: 'Вступ', charCount: 6000 })] }))
    expect(first.code).toBe('ready-to-complete')
    expect(first.link).toBe('editor/intro')
  })

  it('коли всі частини завершено, веде до перевірки', () => {
    const done = [leaf({ id: 'a', completed: true }), leaf({ id: 'contents', kind: 'CONTENTS', targetChars: 0 })]
    const result = codes(state({ leaves: done, progress: 100, tasks: [] }))
    expect(result[0]).toBe('text-complete')
    expect(result).not.toContain('plan-missing')
  })

  it('попереджає про відставання, джерела без посилань і план за межами терміну', () => {
    const result = buildAdvice(
      state({
        progress: 60,
        lagDays: 3,
        pagesPerDay: 2.5,
        sources: { total: 5, uncited: 2 },
        tasks: [task({ title: 'Пізній крок', dueDate: day('2026-12-16') })],
      }),
    )
    const byCode = new Map(result.map((advice) => [advice.code, advice]))
    expect(byCode.get('behind-pace')?.title).toBe('Відставання від рівномірного темпу: 3 дні')
    expect(byCode.get('behind-pace')?.text).toContain('2,5 стор. на день')
    expect(byCode.get('sources-uncited')?.title).toBe('2 джерела без посилань у тексті')
    expect(byCode.get('plan-beyond-deadline')?.text).toContain('1 крок плану припадає')
  })

  it('без джерел радить додати перші', () => {
    expect(codes(state({ sources: { total: 0, uncited: 0 } }))).toContain('sources-missing')
  })

  it('веде крок титульної сторінки на експорт, а список джерел — у літературу', () => {
    const links = (kind: string) =>
      buildAdvice(state({ tasks: [task({ title: 'Крок', sectionId: 'x', sectionKind: kind })] }))[0].link
    expect(links('TITLE_PAGE')).toBe('export')
    expect(links('SOURCES')).toBe('sources')
  })
})

describe('plural', () => {
  it('узгоджує слово з числом', () => {
    expect([1, 2, 5, 11, 21, 22].map((n) => plural(n, 'крок', 'кроки', 'кроків'))).toEqual([
      'крок',
      'кроки',
      'кроків',
      'кроків',
      'крок',
      'кроки',
    ])
  })
})
