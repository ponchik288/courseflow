import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useMe } from './auth'
import { AppShell } from './components/AppShell'
import { Logo } from './components/Logo'
import { ProjectSkeleton } from './components/ProjectState'
import { ErrorState } from './components/ui'
import { AuthPage } from './pages/AuthPage'
import { ComingSoon } from './pages/ComingSoon'
import { Dashboard } from './pages/Dashboard'
import { DefensePage } from './pages/DefensePage'
import { ExportPage } from './pages/ExportPage'
import { Landing } from './pages/Landing'
import { NewProject } from './pages/NewProject'
import { NotFound } from './pages/NotFound'
import { OutlinePage } from './pages/OutlinePage'
import { ProjectOverview } from './pages/ProjectOverview'
import { ReviewPage } from './pages/ReviewPage'
import { Settings } from './pages/Settings'
import { SourcesPage } from './pages/SourcesPage'
import { TasksPage } from './pages/TasksPage'

// Редактор тягне за собою Tiptap і ProseMirror — найважчу частину клієнта, тому його код
// завантажується окремим файлом лише тоді, коли користувач відкриває сторінку «Написання».
const EditorPage = lazy(() => import('./pages/EditorPage').then((module) => ({ default: module.EditorPage })))

const editorElement = (
  <Suspense fallback={<ProjectSkeleton />}>
    <EditorPage />
  </Suspense>
)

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
        <Route path="/projects/:id/sources" element={<SourcesPage />} />
        <Route path="/projects/:id/tasks" element={<TasksPage />} />
        <Route path="/projects/:id/review" element={<ReviewPage />} />
        <Route path="/projects/:id/export" element={<ExportPage />} />
        <Route path="/projects/:id/defense" element={<DefensePage />} />
        <Route path="/projects/:id/editor" element={editorElement} />
        <Route path="/projects/:id/editor/:sectionId" element={editorElement} />
        <Route path="/projects/:id/:section" element={<ComingSoon />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
