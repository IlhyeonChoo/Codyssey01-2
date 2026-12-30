import { Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { Login } from './pages/Login'
import { Home } from './pages/Home'
import { Interests } from './pages/Interests'
import { JobCreate } from './pages/JobCreate'
import { JobDetail } from './pages/JobDetail'
import { JobEdit } from './pages/JobEdit'
import { Jobs } from './pages/Jobs'
import { NotFound } from './pages/NotFound'
import { Skills } from './pages/Skills'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="login" element={<Login />} />
        <Route element={<ProtectedRoute />}>
          <Route index element={<Home />} />
          <Route path="jobs" element={<Jobs />} />
          <Route path="jobs/new" element={<JobCreate />} />
          <Route path="jobs/:id" element={<JobDetail />} />
          <Route path="jobs/:id/edit" element={<JobEdit />} />
          <Route path="interests" element={<Interests />} />
          <Route path="skills" element={<Skills />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
