import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { PageLoader } from './ui/States'

export function RequireAuth({ children }) {
  const { user, loading, profileReady } = useAuth()
  const location = useLocation()
  if (loading || !profileReady) return <PageLoader />
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />
  return children
}

export function RequireAdmin({ children }) {
  const { user, isAdmin, loading, profileReady } = useAuth()
  const location = useLocation()
  if (loading || !profileReady) return <PageLoader />
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />
  if (!isAdmin) return <Navigate to="/" replace />
  return children
}
