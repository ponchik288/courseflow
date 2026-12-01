import { LogOut, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { useMe } from '../auth'
import { Button, Card } from '../components/ui'
import { useLogout } from '../queries'
import { setTheme, useTheme, type ThemeChoice } from '../theme'

const THEMES: { value: ThemeChoice; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Світла', icon: Sun },
  { value: 'dark', label: 'Темна', icon: Moon },
  { value: 'system', label: 'Як у системі', icon: Monitor },
]

export function Settings() {
  const me = useMe()
  const logout = useLogout()
  const { choice } = useTheme()

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-extrabold md:text-3xl">Налаштування</h1>

      <fieldset className="mt-6">
        <legend className="text-lg font-bold">Тема оформлення</legend>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {THEMES.map(({ value, label, icon: Icon }) => (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-3 rounded-xl border bg-surface p-4 text-sm font-semibold transition-colors has-checked:border-accent has-checked:bg-accent-soft"
            >
              <input
                type="radio"
                name="theme"
                value={value}
                checked={choice === value}
                onChange={() => setTheme(value)}
                className="accent-accent"
              />
              <Icon size={18} className="text-muted" aria-hidden="true" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <section aria-labelledby="account-heading" className="mt-8">
        <h2 id="account-heading" className="text-lg font-bold">
          Обліковий запис
        </h2>
        <Card className="mt-3 flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="min-w-0">
            <p className="truncate font-semibold">{me.data?.name}</p>
            <p className="truncate text-sm text-muted">{me.data?.email}</p>
          </div>
          <Button variant="secondary" onClick={() => logout.mutate()} disabled={logout.isPending}>
            <LogOut size={16} aria-hidden="true" />
            Вийти
          </Button>
        </Card>
      </section>
    </div>
  )
}
