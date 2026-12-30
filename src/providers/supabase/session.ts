import { getSupabase } from './client'
import { clearTabProfile } from '../tabProfile'

export type Account = { id: string }
type Credentials = { email: string; password: string }

export function subscribeAccount(listener: (account: Account | null) => void): () => void {
  const { data } = getSupabase().auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') clearTabProfile()
    const user = session?.user
    listener(user && !user.is_anonymous ? { id: user.id } : null)
  })
  return () => data.subscription.unsubscribe()
}

export async function register(credentials: Credentials, redirect: string) {
  const { data, error } = await getSupabase().auth.signUp({
    ...credentials, options: { emailRedirectTo: redirect },
  })
  if (error) return 'rejected'
  return data.session ? 'signedIn' : 'confirmEmail'
}

export async function login(credentials: Credentials) {
  const { error } = await getSupabase().auth.signInWithPassword(credentials)
  if (!error) return 'signedIn'
  return error.code === 'email_not_confirmed' ? 'confirmEmail' : 'rejected'
}

export async function signOut(): Promise<void> {
  const { error } = await getSupabase().auth.signOut({ scope: 'local' })
  if (error) throw error
}
