import {
  CornerDownLeft,
  FolderOpen,
  Gauge,
  LayoutGrid,
  ListChecks,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import { Fragment, useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLogout, useProjects } from '../queries'
import { STAGES, TASKS_PAGE } from '../stages'
import { setTheme } from '../theme'
import { Modal } from './ui'

interface Command {
  id: string
  group: string
  label: string
  icon: LucideIcon
  run: () => void
}

/**
 * Командна палітра (Ctrl+K): пошук по сторінках, роботах і діях з клавіатури.
 * Розмітка відповідає шаблону combobox + listbox, тому палітра працює з читачами екрана.
 */
export function CommandPalette({
  open,
  onClose,
  projectId,
}: {
  open: boolean
  onClose: () => void
  projectId: string | undefined
}) {
  const navigate = useNavigate()
  const projects = useProjects()
  const { mutate: logOut } = useLogout()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  const commands = useMemo<Command[]>(() => {
    const go = (to: string) => () => navigate(to)
    const list: Command[] = []

    if (projectId) {
      const base = `/projects/${projectId}`
      list.push({ id: 'project-overview', group: 'Поточна робота', label: 'Огляд', icon: Gauge, run: go(base) })
      for (const stage of STAGES) {
        list.push({
          id: `project-${stage.path}`,
          group: 'Поточна робота',
          label: stage.title,
          icon: stage.icon,
          run: go(`${base}/${stage.path}`),
        })
      }
      list.push({
        id: 'project-tasks',
        group: 'Поточна робота',
        label: TASKS_PAGE.title,
        icon: ListChecks,
        run: go(`${base}/${TASKS_PAGE.path}`),
      })
    }

    list.push(
      { id: 'dashboard', group: 'Навігація', label: 'Мої роботи', icon: LayoutGrid, run: go('/dashboard') },
      { id: 'new-project', group: 'Навігація', label: 'Нова робота', icon: Plus, run: go('/projects/new') },
      { id: 'settings', group: 'Навігація', label: 'Налаштування', icon: Settings, run: go('/settings') },
    )

    for (const project of projects.data ?? []) {
      if (project.archived || project.id === projectId) continue
      list.push({
        id: `open-${project.id}`,
        group: 'Перейти до роботи',
        label: project.topic,
        icon: FolderOpen,
        run: go(`/projects/${project.id}`),
      })
    }

    list.push(
      { id: 'theme-light', group: 'Тема', label: 'Світла тема', icon: Sun, run: () => setTheme('light') },
      { id: 'theme-dark', group: 'Тема', label: 'Темна тема', icon: Moon, run: () => setTheme('dark') },
      { id: 'theme-system', group: 'Тема', label: 'Тема як у системі', icon: Monitor, run: () => setTheme('system') },
      { id: 'logout', group: 'Обліковий запис', label: 'Вийти', icon: LogOut, run: () => logOut() },
    )
    return list
  }, [navigate, projectId, projects.data, logOut])

  // Кожне слово запиту має траплятися в назві команди або її групи.
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const filtered = commands.filter((command) => {
    const haystack = `${command.label} ${command.group}`.toLowerCase()
    return tokens.every((token) => haystack.includes(token))
  })
  const activeId = filtered[active]?.id

  useEffect(() => {
    if (open && activeId) document.getElementById(`cmd-${activeId}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, activeId])

  function close() {
    setQuery('')
    setActive(0)
    onClose()
  }

  function runCommand(command: Command) {
    close()
    command.run()
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => Math.min(index + 1, filtered.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const command = filtered[active]
      if (command) runCommand(command)
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      label="Пошук і команди"
      className="mx-auto mb-auto mt-[12vh] w-[min(36rem,calc(100vw-2rem))]"
    >
      <div className="flex items-center gap-3 border-b px-4">
        <Search size={18} className="shrink-0 text-muted" aria-hidden="true" />
        <input
          role="combobox"
          aria-expanded="true"
          aria-controls="cmd-list"
          aria-activedescendant={activeId ? `cmd-${activeId}` : undefined}
          aria-label="Пошук і команди"
          placeholder="Куди перейти або що зробити?"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-muted"
        />
        <kbd className="shrink-0 rounded border bg-sunken px-1.5 py-0.5 font-sans text-[11px] font-semibold text-muted">
          Esc
        </kbd>
      </div>
      <ul id="cmd-list" role="listbox" aria-label="Команди" className="max-h-[50vh] overflow-y-auto p-2">
        {filtered.length === 0 && (
          <li role="presentation" className="px-3 py-6 text-center text-sm text-muted">
            Нічого не знайдено
          </li>
        )}
        {filtered.map((command, index) => (
          <Fragment key={command.id}>
            {command.group !== filtered[index - 1]?.group && (
              <li
                role="presentation"
                className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-muted first:pt-1"
              >
                {command.group}
              </li>
            )}
            <li
              id={`cmd-${command.id}`}
              role="option"
              aria-selected={index === active}
              onMouseMove={() => setActive(index)}
              onClick={() => runCommand(command)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${index === active ? 'bg-accent-soft' : ''}`}
            >
              <command.icon size={16} className="shrink-0 text-muted" aria-hidden="true" />
              <span className="truncate">{command.label}</span>
              {index === active && (
                <CornerDownLeft size={14} className="ml-auto shrink-0 text-muted" aria-hidden="true" />
              )}
            </li>
          </Fragment>
        ))}
      </ul>
    </Modal>
  )
}
