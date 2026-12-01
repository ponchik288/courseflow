import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { useMe } from './auth'
import { Layout } from './components/Layout'
import { AuthPage } from './pages/AuthPage'
import { Dashboard } from './pages/Dashboard'
import { NewProject } from './pages/NewProject'
import { ProjectPage } from './pages/ProjectPage'

function Protected() {
  const me = useMe()
  if (me.isPending) return <p className="p-8 text-slate-500">Завантаження…</p>
  if (me.isError) return <p className="p-8 text-red-600">Не вдалося зʼєднатися із сервером.</p>
  if (!me.data) return <Navigate to="/login" replace />
  return (
    <Layout user={me.data}>
      <Outlet />
    </Layout>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route element={<Protected />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/projects/new" element={<NewProject />} />
        <Route path="/projects/:id" element={<ProjectPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  )
}
