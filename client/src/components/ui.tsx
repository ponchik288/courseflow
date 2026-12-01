import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { buttonClass, inputClass, type ButtonSize, type ButtonVariant } from './styles'

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />
}

export function Field({
  label,
  hint,
  className = '',
  ...props
}: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`block ${className}`}>
      <span className="text-sm font-semibold">{label}</span>
      <input className={`mt-1.5 ${inputClass}`} {...props} />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

export function Card({ children, className = 'p-5' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border bg-surface shadow-card ${className}`}>{children}</div>
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-1.5 overflow-hidden rounded-full bg-sunken"
    >
      <div
        className="h-full rounded-full bg-accent transition-[width] duration-500"
        style={{ width: `${value}%` }}
      />
    </div>
  )
}

/** Кільце готовності. Саме число показується поруч текстом, тому кільце приховане від читачів екрана. */
export function ProgressRing({ value, size = 52 }: { value: number; size?: number }) {
  const stroke = 6
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--sunken)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - value / 100)}
        className="transition-[stroke-dashoffset] duration-700"
      />
    </svg>
  )
}

const BADGE_TONES = {
  muted: 'bg-sunken text-muted',
  accent: 'bg-accent-soft text-accent',
  warning: 'bg-sunken text-warning',
  danger: 'bg-danger-soft text-danger',
  success: 'bg-sunken text-success',
}

export function Badge({ children, tone = 'muted' }: { children: ReactNode; tone?: keyof typeof BADGE_TONES }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${BADGE_TONES[tone]}`}
    >
      {children}
    </span>
  )
}

/** Позначка етапу, сторінка якого ще не реалізована. */
export function SoonTag() {
  return (
    <span className="ml-auto shrink-0 rounded-full border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-muted">
      скоро
    </span>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-sunken ${className}`} />
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Сталася помилка'
}

/** Коротке повідомлення про помилку всередині форми. */
export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <p role="alert" className="text-sm font-medium text-danger">
      {errorMessage(error)}
    </p>
  )
}

/** Помилка завантаження цілого блоку з можливістю повторити запит. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border bg-danger-soft p-5">
      <p className="text-sm font-medium text-danger">{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Спробувати ще раз
        </Button>
      )}
    </div>
  )
}

/**
 * Модальне вікно на нативному <dialog>: браузер сам утримує фокус усередині,
 * закриває вікно клавішею Esc і затемнює решту сторінки.
 */
export function Modal({
  open,
  onClose,
  label,
  className = '',
  children,
}: {
  open: boolean
  onClose: () => void
  label: string
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  // Клік по затемненню потрапляє в сам <dialog>, а клік по вмісту — у його нащадків.
  function onBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) onClose()
  }

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={onBackdropClick}
      className={`max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border bg-surface p-0 text-fg shadow-card ${className}`}
    >
      {open && children}
    </dialog>
  )
}

export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  pending = false,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  text: string
  confirmLabel: string
  pending?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal open={open} onClose={onClose} label={title} className="m-auto w-[min(26rem,calc(100vw-2rem))]">
      <div className="p-6">
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="mt-2 text-sm text-muted">{text}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Скасувати
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={pending}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
