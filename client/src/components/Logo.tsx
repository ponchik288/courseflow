/** Знак CourseFlow: маршрут від старту до жовтої точки призначення. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 28 28" className="size-7 shrink-0" aria-hidden="true">
        <rect width="28" height="28" rx="8" fill="var(--accent)" />
        <path
          d="M7 20h5.5a3 3 0 0 0 3-3v-6a3 3 0 0 1 3-3H21"
          fill="none"
          stroke="var(--accent-fg)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="7" cy="20" r="2.4" fill="var(--accent-fg)" />
        <circle cx="21" cy="8" r="2.6" fill="var(--marker)" />
      </svg>
      {!compact && (
        <span className="text-[17px] font-extrabold tracking-tight">
          Course<span className="text-accent">Flow</span>
        </span>
      )}
    </span>
  )
}
