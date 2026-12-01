import {
  ChevronRight,
  Gauge,
  LayoutGrid,
  ListChecks,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom'
import type { User } from '../api'
import { useLogout, useProject } from '../queries'
import { projectPageTitle, STAGES, TASKS_PAGE } from '../stages'
import { CommandPalette } from './CommandPalette'
import { Logo } from './Logo'
import { iconButtonClass } from './styles'
import { ThemeToggle } from './ThemeToggle'
import { Modal, SoonTag } from './ui'

const GLOBAL_PAGE_TITLES: Record<string, string> = {
  '/projects/new': 'Нова робота',
  '/settings': 'Налаштування',
}

function NavItem({
  to,
  icon: Icon,
  end = false,
  soon = false,
  onNavigate,
  children,
}: {
  to: string
  icon: LucideIcon
  end?: boolean
  soon?: boolean
  onNavigate: () => void
  children: ReactNode
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded-lg px-2 py-2 text-sm font-medium transition-colors ${
          isActive ? 'bg-sunken text-fg' : 'text-muted hover:bg-sunken hover:text-fg'
        }`
      }
    >
      <Icon size={17} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{children}</span>
      {soon && <SoonTag />}
    </NavLink>
  )
}

/** Етапи роботи у вигляді лінії зі станціями: порядок у меню збігається з порядком виконання. */
function RouteNav({ projectId, onNavigate }: { projectId: string; onNavigate: () => void }) {
  return (
    <ol className="relative before:absolute before:bottom-4 before:left-[19.5px] before:top-4 before:z-10 before:w-px before:bg-border">
      {STAGES.map((stage, index) => (
        <li key={stage.path}>
          <NavLink
            to={`/projects/${projectId}/${stage.path}`}
            onClick={onNavigate}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors ${
                isActive ? 'text-fg' : 'text-muted hover:bg-sunken hover:text-fg'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`relative z-20 grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-bold tabular-nums transition-colors ${
                    isActive
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'bg-surface text-muted group-hover:border-accent group-hover:text-accent'
                  }`}
                >
                  {index + 1}
                </span>
                <span className={`truncate ${isActive ? 'marker font-bold' : 'font-medium'}`}>{stage.title}</span>
                {!stage.ready && <SoonTag />}
              </>
            )}
          </NavLink>
        </li>
      ))}
    </ol>
  )
}

function Sidebar({
  user,
  projectId,
  topic,
  onNavigate,
}: {
  user: User
  projectId: string | undefined
  topic: string | undefined
  onNavigate: () => void
}) {
  const logout = useLogout()
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')

  return (
    <div className="flex h-full flex-col border-r bg-surface">
      <Link to="/dashboard" onClick={onNavigate} className="flex h-14 shrink-0 items-center px-4" aria-label="CourseFlow: мої роботи">
        <Logo />
      </Link>

      <nav aria-label="Основна навігація" className="flex-1 space-y-1 overflow-y-auto px-3 pb-4 pt-2">
        <NavItem to="/dashboard" icon={LayoutGrid} end onNavigate={onNavigate}>
          Мої роботи
        </NavItem>
        <NavItem to="/projects/new" icon={Plus} end onNavigate={onNavigate}>
          Нова робота
        </NavItem>

        {projectId && (
          <>
            <div className="px-2 pb-1 pt-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Поточна робота</p>
              <p className="mt-1 line-clamp-2 text-sm font-semibold" title={topic}>
                {topic ?? '…'}
              </p>
            </div>
            <NavItem to={`/projects/${projectId}`} icon={Gauge} end onNavigate={onNavigate}>
              Огляд
            </NavItem>
            <p className="px-2 pb-1 pt-4 text-xs font-semibold uppercase tracking-wider text-muted">Маршрут</p>
            <RouteNav projectId={projectId} onNavigate={onNavigate} />
            <p className="px-2 pb-1 pt-4 text-xs font-semibold uppercase tracking-wider text-muted">Інструменти</p>
            <NavItem
              to={`/projects/${projectId}/${TASKS_PAGE.path}`}
              icon={ListChecks}
              soon={!TASKS_PAGE.ready}
              onNavigate={onNavigate}
            >
              {TASKS_PAGE.title}
            </NavItem>
          </>
        )}
      </nav>

      <div className="flex shrink-0 items-center gap-2 border-t p-3">
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent"
        >
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
        </div>
        <Link to="/settings" onClick={onNavigate} aria-label="Налаштування" title="Налаштування" className={iconButtonClass}>
          <Settings size={17} aria-hidden="true" />
        </Link>
        <button
          type="button"
          onClick={() => logout.mutate()}
          aria-label="Вийти"
          title="Вийти"
          className={iconButtonClass}
        >
          <LogOut size={17} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

function Breadcrumbs({ projectId, topic }: { projectId: string | undefined; topic: string | undefined }) {
  const { pathname } = useLocation()
  const pageTitle = projectId
    ? projectPageTitle(pathname.split('/')[3])
    : (GLOBAL_PAGE_TITLES[pathname] ?? null)
  const separator = <ChevronRight size={14} className="shrink-0 text-muted" aria-hidden="true" />

  return (
    <nav aria-label="Навігаційний ланцюжок" className="flex min-w-0 items-center gap-1.5 text-sm">
      <Link to="/dashboard" className="shrink-0 py-1 font-medium text-muted transition-colors hover:text-fg">
        Мої роботи
      </Link>
      {projectId && (
        <>
          {separator}
          <Link
            to={`/projects/${projectId}`}
            className={`truncate py-1 font-medium transition-colors hover:text-fg ${pageTitle ? 'text-muted' : 'text-fg'}`}
            aria-current={pageTitle ? undefined : 'page'}
          >
            {topic ?? '…'}
          </Link>
        </>
      )}
      {pageTitle && (
        <>
          {separator}
          <span className="shrink-0 font-semibold" aria-current="page">
            {pageTitle}
          </span>
        </>
      )}
    </nav>
  )
}

/** Каркас усіх сторінок після входу: бічне меню, верхня панель і командна палітра. */
export function AppShell({ user }: { user: User }) {
  const { pathname } = useLocation()
  const match = useMatch('/projects/:id/*')
  const matchedId = match?.params.id
  const projectId = matchedId && matchedId !== 'new' ? matchedId : undefined
  const project = useProject(projectId)
  const [menuOpen, setMenuOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)

  useEffect(() => {
    // event.code не залежить від розкладки, тож Ctrl+K працює і з українською клавіатурою.
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyK') {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const topic = project.data?.topic
  const closeMenu = () => setMenuOpen(false)
  // Сторінка з аркушем А4 і списком розділів потребує ширшої області, ніж решта сторінок.
  const segments = pathname.split('/')
  const wide = segments[3] === 'editor'
  // Ключ анімації появи: перехід між розділами в редакторі не вважається зміною сторінки.
  const pageKey = segments.slice(0, 4).join('/')

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-fg"
      >
        Перейти до вмісту
      </a>

      <div className="sticky top-0 hidden h-dvh w-64 shrink-0 md:block">
        <Sidebar user={user} projectId={projectId} topic={topic} onNavigate={closeMenu} />
      </div>

      <Modal
        open={menuOpen}
        onClose={closeMenu}
        label="Меню"
        className="m-0 h-dvh max-h-dvh w-72 max-w-[85vw] rounded-none border-0 md:hidden"
      >
        <Sidebar user={user} projectId={projectId} topic={topic} onNavigate={closeMenu} />
      </Modal>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-bg/85 px-3 backdrop-blur md:px-6">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Відкрити меню"
            className={`${iconButtonClass} md:hidden`}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <Breadcrumbs projectId={projectId} topic={topic} />
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Пошук і команди"
              aria-keyshortcuts="Control+K"
              className="flex h-9 items-center gap-2 rounded-lg border bg-surface px-2.5 text-sm text-muted transition-colors hover:text-fg sm:px-3"
            >
              <Search size={16} aria-hidden="true" />
              <span className="hidden lg:inline">Пошук і команди</span>
              <kbd className="hidden rounded border bg-sunken px-1.5 py-0.5 font-sans text-[11px] font-semibold sm:inline">
                Ctrl K
              </kbd>
            </button>
            <ThemeToggle />
          </div>
        </header>

        <main id="main" tabIndex={-1} className="flex-1 px-4 py-6 outline-none md:px-8 md:py-8">
          {/* key перезапускає анімацію появи під час переходу між сторінками */}
          <div key={pageKey} className={`mx-auto animate-enter ${wide ? 'max-w-[72rem]' : 'max-w-5xl'}`}>
            <Outlet />
          </div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} projectId={projectId} />
    </div>
  )
}
