import { Navigate, Route, Routes } from 'react-router-dom'
import { useMe } from './auth'
import { AppShell } from './components/AppShell'
import { Logo } from './components/Logo'
import { ErrorState } from './components/ui'
import { AuthPage } from './pages/AuthPage'
import { ComingSoon } from './pages/ComingSoon'
import { Dashboard } from './pages/Dashboard'
import { Landing } from './pages/Landing'
import { NewProject } from './pages/NewProject'
import { NotFound } from './pages/NotFound'
import { OutlinePage } from './pages/OutlinePage'
import { ProjectOverview } from './pages/ProjectOverview'
import { Settings } from './pages/Settings'

/** Сторінки, доступні лише після входу; інакше — перехід на форму входу. */
function Protected() {
  const me = useMe()
  if (me.isPending) {
    return (
      <div role="status" className="grid min-h-dvh place-items-center">
        <div className="animate-pulse">
          <Logo />
        </div>
        <span className="sr-only">Завантаження</span>
      </div>
    )
  }
  if (me.isError) {
    return (
      <div className="mx-auto max-w-md px-4 py-24">
        <ErrorState error={me.error} onRetry={() => me.refetch()} />
      </div>
    )
  }
  if (!me.data) return <Navigate to="/login" replace />
  return <AppShell user={me.data} />
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route element={<Protected />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/projects/new" element={<NewProject />} />
        <Route path="/projects/:id" element={<ProjectOverview />} />
        <Route path="/projects/:id/outline" element={<OutlinePage />} />
        <Route path="/projects/:id/:section" element={<ComingSoon />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
