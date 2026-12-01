import { Link } from 'react-router-dom'
import { ApiError } from '../api'
import { buttonClass } from './styles'
import { ErrorState, Skeleton } from './ui'

/** Заглушка на час завантаження роботи: повторює форму сторінки, щоб вміст не стрибав. */
export function ProjectSkeleton() {
  return (
    <div role="status">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="mt-3 h-9 w-full max-w-xl" />
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="mt-8 h-64 rounded-2xl" />
      <span className="sr-only">Завантаження роботи</span>
    </div>
  )
}

/**
 * Помилка завантаження роботи. Сервер відповідає 404 і на чужу, і на неіснуючу роботу,
 * тому повідомлення не розкриває, який саме це випадок.
 */
export function ProjectError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (error instanceof ApiError && error.status === 404) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-2xl font-extrabold">Роботу не знайдено</h1>
        <p className="mt-2 text-muted">Можливо, її видалено або вона належить іншому користувачеві.</p>
        <Link to="/dashboard" className={buttonClass('secondary', 'md', 'mt-6')}>
          До моїх робіт
        </Link>
      </div>
    )
  }
  return <ErrorState error={error} onRetry={onRetry} />
}
