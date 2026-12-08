import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { useAuth } from './context/useAuth'
import { Footer, Header, Protected } from './components/Layout'
import { AdminPage } from './pages/AdminPage'
import {
  AboutPage, AuthPage, BrowsePage, DashboardPage, HomePage, MatchesPage,
  PetDetailPage, ProfilePage, ReportFormPage,
} from './pages'
import './App.css'

function GuestRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <div className="page-loading">Checking your account…</div>
  return user ? <Navigate to="/dashboard" replace /> : children
}

function AppRoutes() {
  const { authError, user } = useAuth()
  return <><Header />{authError && <div className="auth-error-banner" role="alert">{authError}</div>}<main><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/about" element={<AboutPage />} />
    <Route path="/browse" element={<BrowsePage />} />
    <Route path="/map" element={<Navigate to="/browse" replace />} />
    <Route path="/login" element={<GuestRoute><AuthPage mode="login" /></GuestRoute>} />
    <Route path="/register" element={<GuestRoute><AuthPage mode="register" /></GuestRoute>} />
    <Route path="/pet/:kind/:id" element={<PetDetailPage />} />
    <Route path="/report/:kind" element={<Protected><ReportFormPage /></Protected>} />
    <Route path="/report/:kind/:id" element={<Protected><ReportFormPage /></Protected>} />
    <Route path="/dashboard" element={<Protected><DashboardPage /></Protected>} />
    <Route path="/admin" element={<Protected>{user?.role === 'admin' ? <AdminPage /> : <Navigate to="/dashboard" replace />}</Protected>} />
    <Route path="/matches" element={<Protected><MatchesPage /></Protected>} />
    <Route path="/profile" element={<Protected><ProfilePage /></Protected>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></main><Footer /></>
}

export default function App() {
  return <BrowserRouter><AuthProvider><AppRoutes /></AuthProvider></BrowserRouter>
}
