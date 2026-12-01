import { ArrowRight, BookOpen, Check, ClipboardCheck, ListTree } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useMe } from '../auth'
import { Logo } from '../components/Logo'
import { buttonClass } from '../components/styles'
import { ThemeToggle } from '../components/ThemeToggle'

const ROUTE = [
  { title: 'Створення', text: 'Тема, керівник і термін захисту' },
  { title: 'Структура', text: 'Обовʼязкові частини за вимогами факультету' },
  { title: 'Література', text: 'Справжні публікації з DOI, а не вигадані джерела' },
  { title: 'Написання', text: 'Текст, рисунки, таблиці й лістинги з автонумерацією' },
  { title: 'Перевірка', text: 'Що ще не готово до здачі' },
  { title: 'Експорт', text: 'Word із полями, шрифтом і нумерацією сторінок' },
  { title: 'Захист', text: 'План слайдів, доповідь і запитання комісії' },
]

/** Ілюстрація маршруту показує приклад стану: дві станції пройдено, третя поточна. */
const DEMO_CURRENT = 2

const PRINCIPLES = [
  {
    icon: ListTree,
    title: 'Структура за вимогами',
    text: 'Шаблон повторює вимоги до курсової: від анотації до додатка з описом коду.',
  },
  {
    icon: BookOpen,
    title: 'Справжні джерела',
    text: 'Пошук у базі Crossref і посилання в тексті, які не розходяться зі списком літератури.',
  },
  {
    icon: ClipboardCheck,
    title: 'Перевірка перед друком',
    text: 'Порожні розділи, посилання без джерел і пропущені підписи знаходяться автоматично.',
  },
]

export function Landing() {
  const me = useMe()
  const signedIn = Boolean(me.data)

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 md:px-8">
        <Link to="/" aria-label="CourseFlow">
          <Logo />
        </Link>
        <div className="flex items-center gap-1.5">
          <ThemeToggle />
          {signedIn ? (
            <Link to="/dashboard" className={buttonClass('primary', 'sm')}>
              До моїх робіт
            </Link>
          ) : (
            <>
              <Link to="/login" className={buttonClass('ghost', 'sm')}>
                Увійти
              </Link>
              <Link to="/register" className={buttonClass('primary', 'sm')}>
                Почати
              </Link>
            </>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 md:px-8">
        <section className="grid items-center gap-10 py-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:py-16">
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-accent">Робоче середовище для курсової</p>
            <h1 className="mt-4 text-4xl font-extrabold leading-[1.1] sm:text-5xl">
              Курсова — це <span className="marker">маршрут</span>, а не порожній документ
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted">
              CourseFlow веде від теми до захисту: тримає структуру за вимогами факультету, показує, що робити далі
              і скільки ще лишилось до терміну.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={signedIn ? '/dashboard' : '/register'} className={buttonClass('primary', 'md', 'h-11 px-5')}>
                {signedIn ? 'До моїх робіт' : 'Почати роботу'}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              {!signedIn && (
                <Link to="/login" className={buttonClass('secondary', 'md', 'h-11 px-5')}>
                  У мене вже є обліковий запис
                </Link>
              )}
            </div>
          </div>

          <div className="rounded-2xl border bg-surface p-5 shadow-card sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Маршрут роботи · приклад</p>
            <ol className="relative mt-4 before:absolute before:bottom-6 before:left-[13.5px] before:top-6 before:w-px before:bg-border">
              {ROUTE.map((step, index) => {
                const done = index < DEMO_CURRENT
                const current = index === DEMO_CURRENT
                const dot = done
                  ? 'border-accent bg-accent text-accent-fg'
                  : current
                    ? 'border-accent bg-surface text-accent'
                    : 'bg-surface text-muted'
                return (
                  <li key={step.title} className="flex gap-4 py-2">
                    <span
                      className={`relative z-10 mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border text-xs font-bold tabular-nums ${dot}`}
                    >
                      {done ? <Check size={14} aria-hidden="true" /> : index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold">
                        {current ? <span className="marker">{step.title}</span> : step.title}
                        {done && <span className="sr-only"> — виконано</span>}
                        {current && <span className="sr-only"> — поточний етап</span>}
                      </p>
                      <p className="text-sm text-muted">{step.text}</p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>
        </section>

        <section aria-label="Чим допомагає CourseFlow" className="grid gap-8 border-t pt-10 md:grid-cols-3">
          {PRINCIPLES.map(({ icon: Icon, title, text }) => (
            <div key={title}>
              <Icon size={22} className="text-accent" aria-hidden="true" />
              <h2 className="mt-3 text-base font-bold">{title}</h2>
              <p className="mt-1 text-sm text-muted">{text}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted md:px-8">
          CourseFlow · курсова робота · ЛНУ імені Івана Франка, 2026
        </div>
      </footer>
    </div>
  )
}
