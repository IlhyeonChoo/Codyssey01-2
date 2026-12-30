import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { JobCard } from '../components/JobCard'
import { Loading } from '../components/Loading'
import { useJobs, useTodayKst } from '../hooks/useJobs'
import { sortJobs, type SortOrder } from '../lib/sortJobs'
import styles from './Jobs.module.css'

export function Home() {
  const { data, loading, error, reload, replaceJob } = useJobs()
  const [order, setOrder] = useState<SortOrder>('deadline')
  const today = useTodayKst()
  const navigate = useNavigate()
  const active = sortJobs(data, order, today)

  return (
    <div className={styles.page}>
      <title>진행 중인 공고 · JobTrack</title>
      <div className={styles.heading}>
        <h1>진행 중인 공고</h1>
        {active.length > 0 && (
          <label className={styles.sort}>
            <span>정렬</span>
            <select aria-label="정렬" value={order}
              onChange={event => setOrder(event.target.value as SortOrder)}>
              <option value="deadline">마감 임박순</option>
              <option value="priority">중요도순</option>
            </select>
          </label>
        )}
      </div>
      {loading ? <Loading label="공고를 불러오는 중…" />
        : error ? <ErrorState message={error} onRetry={reload} />
        : !data.length ? (
          <EmptyState message="아직 등록한 공고가 없어요.">
            <Link to="/jobs/new">첫 공고 등록하기 →</Link>
          </EmptyState>
        ) : !active.length ? (
          <EmptyState message="진행 중인 공고가 없어요.">
            <Link to="/jobs">내 공고 보기</Link>
          </EmptyState>
        ) : (
          <div className={styles.grid}>
            {active.map(job => (
              <JobCard key={job.id} job={job} onSaved={replaceJob}
                onSkill={skill => navigate(`/jobs?skill=${encodeURIComponent(skill)}`)} />
            ))}
          </div>
        )}
    </div>
  )
}
