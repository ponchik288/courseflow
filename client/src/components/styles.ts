export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'md' | 'sm'

const BUTTON_BASE =
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:pointer-events-none disabled:opacity-60'

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover',
  secondary: 'border bg-surface text-fg hover:bg-sunken',
  ghost: 'text-muted hover:bg-sunken hover:text-fg',
  // Колір тексту — тло поверхні: біле у світлій темі й темне у темній, тож контраст зберігається в обох.
  danger: 'bg-danger text-surface hover:opacity-90',
}

const BUTTON_SIZES: Record<ButtonSize, string> = {
  md: 'h-10 px-4 text-sm',
  sm: 'h-8 px-3 text-[13px]',
}

/** Класи кнопки. Потрібні окремо від компонента Button, щоб так само оформлювати посилання. */
export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = ''): string {
  return `${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${extra}`
}

export const inputClass =
  'w-full rounded-lg border bg-surface px-3 py-2 text-sm text-fg transition-colors placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30'

export const iconButtonClass =
  'grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-sunken hover:text-fg'
