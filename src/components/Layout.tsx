import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { getSupabase } from '../lib/supabase'
import styles from './Layout.module.css'

function Header() {
  const [open, setOpen] = useState(false)

  const { user } = useAuth()
  const [error, setError] = useState(false)
  const [pending, setPending] = useState(false)

  async function logout() {
    setPending(true)
    setError(false)
    try {
      const { error } = await getSupabase().auth.signOut({ scope: 'local' })
      setError(Boolean(error))
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Link to="/" className={styles.brand}>
          <img src="/jobtrack.svg" width="34" height="34" alt="" />
          JobTrack
        </Link>
        {user && (
          <>
            <Link to="/jobs/new" className={styles.create}>
              <span aria-hidden="true">+</span>공고 등록
            </Link>
            <button
              type="button"
              className={styles.toggle}
              aria-label="메뉴"
              aria-controls="navigation"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                <path d={open ? 'M5 5l14 14M19 5L5 19' : 'M3 5h18M3 12h18M3 19h18'}
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
            <nav id="navigation" aria-label="주 메뉴" className={styles.nav} data-open={open}>
              <NavLink to="/">홈</NavLink>
              <NavLink to="/jobs">내 공고</NavLink>
              <NavLink to="/interests">관심 설정</NavLink>
              <button type="button" className={styles.logout} onClick={logout} disabled={pending}>
                로그아웃
              </button>
            </nav>
          </>
        )}
      </div>
      {user && error && <p role="alert" className="error">로그아웃에 실패했어요. 다시 시도해 주세요.</p>}
    </header>
  )
}

export function Layout() {
  const location = useLocation()

  return (
    <>
      <Header key={location.key} />
      <main className={styles.main}>
        <Outlet />
      </main>
    </>
  )
}
