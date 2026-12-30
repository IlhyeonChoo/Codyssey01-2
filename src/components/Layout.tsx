import { useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { ProfileContext, useProfile, useProfileState } from '../hooks/useProfile'
import { signOut } from '../providers'
import styles from './Layout.module.css'

const paths = {
  home: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  jobs: 'M5 7h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18m-9-1v3',
  interests: 'M3 6h4m4 0h10M3 18h10m4 0h4M7 4h4v4H7zM13 16h4v4h-4z',
  skills: 'M4 20V10m8 10V4m8 16v-7',
  add: 'M5 12h14M12 5v14',
  logout: 'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5m0-9h11m-5-5 5 5-5 5',
  close: 'M5 5l14 14M19 5 5 19',
  menu: 'M3 5h18M3 12h18M3 19h18',
}

function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d={paths[name]} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function SkillSummary() {
  const location = useLocation()
  const { data, loading, error } = useProfile()
  if (loading || error) return null

  return (
    <section className={styles.summary} aria-label="내 보유 기술">
      <strong>내 보유 기술</strong>
      {data?.length ? (
        <div className={styles.tags}>
          {data.slice(0, 5).map(skill => <span key={skill}>{skill}</span>)}
          {data.length > 5 && <span>+{data.length - 5}</span>}
        </div>
      ) : <p>{data ? '등록한 기술이 없어요.' : '역량 비교에서 보유 기술을 등록하세요.'}</p>}
      <Link to={location.pathname === '/skills' ? location.search + '#owned' : '/skills#owned'}>
        기술 편집 <span aria-hidden="true">→</span>
      </Link>
    </section>
  )
}

function Header() {
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const { user } = useAuth()
  const [error, setError] = useState(false)
  const [pending, setPending] = useState(false)

  async function logout() {
    setPending(true)
    setError(false)
    try {
      await signOut()
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <header className={styles.header} onKeyDown={event => {
      if (open && event.key === 'Escape') {
        setOpen(false)
        toggle.current?.focus()
      }
    }}>
      <Link to="/" className={styles.brand}>
        <img src="/jobtrack.svg" width="29" height="29" alt="" />
        JobTrack
      </Link>
      {user && (
        <>
          <span className={styles.caption}>채용 공고 관리 · SkillPath</span>
          <Link to="/jobs/new" className={`button ${styles.create}`}>
            <Icon name="add" />공고 등록
          </Link>
          <button type="button" ref={toggle} className={styles.toggle} aria-label="메뉴"
            aria-controls="navigation" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name={open ? 'close' : 'menu'} />
          </button>
          <nav id="navigation" aria-label="주 메뉴" className={styles.nav} data-open={open}>
            <NavLink to="/"><Icon name="home" />홈</NavLink>
            <NavLink to="/jobs"><Icon name="jobs" />내 공고</NavLink>
            <NavLink to="/interests"><Icon name="interests" />관심 설정</NavLink>
            <NavLink to="/skills"><Icon name="skills" />역량 비교</NavLink>
            <SkillSummary />
            <button type="button" className={styles.logout} onClick={logout} disabled={pending}>
              <Icon name="logout" /> 로그아웃
            </button>
            {error && <p role="alert" className="error">로그아웃에 실패했어요. 다시 시도해 주세요.</p>}
          </nav>
        </>
      )}
    </header>
  )
}

export function Layout() {
  const location = useLocation()
  const { user } = useAuth()
  const profile = useProfileState()

  return (
    <ProfileContext value={profile}>
      <div className={user ? styles.shell : styles.public}>
        <Header key={location.key} />
        <main className={styles.main}><Outlet /></main>
      </div>
    </ProfileContext>
  )
}
