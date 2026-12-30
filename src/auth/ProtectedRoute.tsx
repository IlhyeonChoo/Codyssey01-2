import { useEffect, useRef } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { Loading } from '../components/Loading'
import { useAuth } from './AuthContext'

export function ProtectedRoute() {
  const { user, loading } = useAuth()
  const { pathname, search, hash } = useLocation()
  const previousOwner = useRef<string | null>(null)
  useEffect(() => {
    if (user) previousOwner.current = user.id
  }, [user])

  if (loading) return <Loading label="로그인 상태 확인 중…" />
  if (!user) {
    const state = previousOwner.current ? null : { from: pathname + search + hash }
    return <Navigate to="/login" state={state} replace />
  }
  if (previousOwner.current && previousOwner.current !== user.id) {
    return <Navigate to="/" replace />
  }
  return <Outlet key={user.id} />
}
