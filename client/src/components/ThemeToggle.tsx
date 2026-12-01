import { Moon, Sun } from 'lucide-react'
import { setTheme, useTheme } from '../theme'
import { iconButtonClass } from './styles'

export function ThemeToggle() {
  const { dark } = useTheme()
  const label = dark ? 'Увімкнути світлу тему' : 'Увімкнути темну тему'
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={label}
      title={label}
      className={iconButtonClass}
    >
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  )
}
