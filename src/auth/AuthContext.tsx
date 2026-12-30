import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { subscribeAccount, type Account } from '../providers'

type AuthState = {
  user: Account | null
  loading: boolean
  error: string | null
}

const AuthContext = createContext<AuthState | null>(null)

export function useAuth() {
  const state = useContext(AuthContext)
  if (!state) throw new Error('AuthProvider is required')
  return state
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, loading: true, error: null })

  useEffect(() => {
    let active = true
    try {
      const unsubscribe = subscribeAccount(user => {
        if (active) setState({ user, loading: false, error: null })
      })
      return () => {
        active = false
        unsubscribe()
      }
    } catch (error) {
      setState({
        user: null,
        loading: false,
        error: error instanceof Error ? error.message : '인증 서비스에 연결할 수 없어요.',
      })
    }
  }, [])

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}
