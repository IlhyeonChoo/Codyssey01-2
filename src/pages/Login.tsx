import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { Button } from '../components/Button'
import { FormField } from '../components/FormField'
import { Loading } from '../components/Loading'
import { workerEnabled } from '../lib/analysisMode'
import { login, register } from '../providers'
import styles from './Login.module.css'

function returnPath(from: unknown) {
  if (typeof from !== 'string' || !/^\/(?!\/)/.test(from) || from.includes('\\')) return '/'
  if (!URL.canParse(from, location.origin)) return '/'
  const url = new URL(from, location.origin)
  const internal = /^\/(?:jobs(?:\/[^/]+(?:\/edit)?)?|interests|skills)?\/?$/i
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
      if (signup) {
        const status = await register(credentials, location.origin + target)
        if (status === 'rejected') {
          setError('가입하지 못했어요. 이메일과 비밀번호 조건을 확인하고 다시 시도해 주세요.')
        } else if (status === 'confirmEmail') {
          setPassword('')
          setSignup(false)
          setConfirmation(true)
        }
      } else {
        const status = await login(credentials)
        if (status !== 'signedIn') {
          setError(status === 'confirmEmail'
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
      <div>
        <p><strong>{workerEnabled
          ? '관심 공고와 지원 단계를 관리하고, SkillPath로 내게 필요한 기술과 AWS 교육과정을 확인하세요.'
          : '관심 공고와 지원 단계를 관리하고, 공고의 요구 기술을 내 보유 기술과 비교해 보세요.'}</strong></p>
        <p className={styles.steps}>
          <span>① 공고 등록</span>›<span>② 역량 비교</span>›<span>③ {workerEnabled ? '학습 추천' : '학습 후보'}</span>
        </p>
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
            <div className={styles.buttons}>
              <Button disabled={pending}>{pending ? '인증 중…' : signup ? '가입하기' : '로그인'}</Button>
              <button type="button" className="secondary" disabled={pending} onClick={() => {
                setSignup(!signup)
                setError('')
                setConfirmation(false)
                setPassword('')
              }}>
                {signup ? '로그인으로 돌아가기' : '회원가입'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
