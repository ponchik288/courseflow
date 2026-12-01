import { Link } from 'react-router-dom'
import { buttonClass } from '../components/styles'

export function NotFound() {
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <p className="text-sm font-bold uppercase tracking-wider text-accent">Помилка 404</p>
      <h1 className="mt-3 text-2xl font-extrabold">Такої сторінки немає</h1>
      <p className="mt-2 text-muted">Можливо, адресу введено з помилкою або сторінку перенесено.</p>
      <Link to="/dashboard" className={buttonClass('secondary', 'md', 'mt-6')}>
        До моїх робіт
      </Link>
    </div>
  )
}
