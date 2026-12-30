import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { Button } from '../components/Button'
import { FormField } from '../components/FormField'
import { Loading } from '../components/Loading'
import { getSupabase } from '../lib/supabase'
import styles from './Login.module.css'

function returnPath(from: unknown) {
  if (typeof from !== 'string' || !/^\/(?!\/)/.test(from) || from.includes('\\')) return '/'
  if (!URL.canParse(from, location.origin)) return '/'
  const url = new URL(from, location.origin)
  const internal = /^\/(?:jobs(?:\/[^/]+(?:\/edit)?)?|interests)?\/?$/i
  return url.origin === location.origin && !url.pathname.startsWith('//') && internal.test(url.pathname)
    ? url.pathname + url.search + url.hash
    : '/'
}

export function Login() {
  const { user, loading, error: configError } = useAuth()
  const { state } = useLocation()
  const [signup, setSignup] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState(false)
  const target = returnPath(state?.from)

  if (loading) return <Loading label="로그인 상태 확인 중…" />
  if (user) return <Navigate to={target} replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError('')
    setConfirmation(false)
    try {
      const credentials = { email: email.trim(), password }
      const { auth } = getSupabase()
      if (signup) {
        const { data, error } = await auth.signUp({
          ...credentials,
          options: { emailRedirectTo: location.origin + target },
        })
        if (error) {
          setError('가입하지 못했어요. 이메일과 비밀번호 조건을 확인하고 다시 시도해 주세요.')
        } else if (!data.session) {
          setPassword('')
          setSignup(false)
          setConfirmation(true)
        }
      } else {
        const { error } = await auth.signInWithPassword(credentials)
        if (error) {
          setError(error.code === 'email_not_confirmed'
            ? '먼저 이메일의 확인 링크를 열어 주세요.'
            : '이메일과 비밀번호를 확인하고 다시 시도해 주세요.')
        }
      }
    } catch {
      setError('인증 요청에 실패했어요. 네트워크 연결을 확인하고 다시 시도해 주세요.')
    } finally {
      setPending(false)
    }
  }

  const title = signup ? '회원가입' : '로그인'
  return (
    <div className={styles.login}>
      <title>{`${title} · JobTrack`}</title>
      <div className={styles.intro}>
        <img src="/folder.svg" width="224" height="160" alt="" />
        <h2>관심 공고부터 최종 합격까지</h2>
        <p className="muted">채용 공고를 모아 두고 마감일과 지원 단계를 한눈에 확인하세요.</p>
      </div>
      <div className="panel">
        <h1>{title}</h1>
        {configError ? <p role="alert" className="error">{configError}</p> : (
          <form onSubmit={submit}>
            <FormField label="이메일">
              <input type="email" required autoComplete="email" value={email}
                onChange={event => setEmail(event.target.value)} />
            </FormField>
            <FormField label="비밀번호">
              <input type="password" required minLength={signup ? 6 : undefined}
                autoComplete={signup ? 'new-password' : 'current-password'}
                value={password} onChange={event => setPassword(event.target.value)} />
            </FormField>
            {signup && <small className="muted">비밀번호는 6자 이상 입력해 주세요.</small>}
            {confirmation && <p role="status">이메일로 받은 확인 링크를 열고 로그인해 주세요.</p>}
            {error && <p role="alert" className="error">{error}</p>}
            <Button disabled={pending}>{pending ? '인증 중…' : signup ? '가입하기' : '로그인'}</Button>
            <button type="button" className="secondary" disabled={pending} onClick={() => {
              setSignup(!signup)
              setError('')
              setConfirmation(false)
              setPassword('')
            }}>
              {signup ? '로그인으로 돌아가기' : '회원가입'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
