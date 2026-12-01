import { useSyncExternalStore } from 'react'

export type ThemeChoice = 'light' | 'dark' | 'system'

const STORAGE_KEY = 'cf-theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

function readChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored === 'light' || stored === 'dark' ? stored : 'system'
  } catch {
    return 'system'
  }
}

let choice: ThemeChoice = readChoice()

function isDark(): boolean {
  return choice === 'dark' || (choice === 'system' && media.matches)
}

function apply() {
  document.documentElement.classList.toggle('dark', isDark())
  for (const listener of listeners) listener()
}

// Якщо обрано «як у системі», тема змінюється разом із налаштуванням ОС.
media.addEventListener('change', apply)
apply()

export function setTheme(next: ThemeChoice) {
  choice = next
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Сховище недоступне (приватний режим): тема діятиме до перезавантаження сторінки.
  }
  apply()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// Знімок має бути примітивом, щоб React не перемальовував компоненти без потреби.
function snapshot(): string {
  return `${choice}:${isDark() ? 'dark' : 'light'}`
}

/** Обрана користувачем тема та те, чи зараз фактично увімкнена темна. */
export function useTheme(): { choice: ThemeChoice; dark: boolean } {
  const [current, resolved] = useSyncExternalStore(subscribe, snapshot).split(':')
  return { choice: current as ThemeChoice, dark: resolved === 'dark' }
}
