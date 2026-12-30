import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { JobCard } from '../components/JobCard'
import { Loading } from '../components/Loading'
import { useInterests } from '../hooks/useInterests'
import { useJobs, useTodayKst } from '../hooks/useJobs'
import { matchesInterests } from '../lib/interests'
import { STAGES, type Job } from '../lib/jobs'
import { summarizeJobs } from '../lib/summary'
import styles from './Jobs.module.css'

type JobListProps = { jobs: Job[]; onSaved: (job: Job) => void }

function JobList({ jobs, onSaved }: JobListProps) {
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState(false)
  const interests = useInterests()
  const today = useTodayKst()
  const { stages, deadlines } = useMemo(() => summarizeJobs(jobs, today), [jobs, today])
  const stage = params.get('stage') ?? ''
  const role = params.get('role') ?? ''
  const skill = params.get('skill') ?? ''
  const interested = params.get('interested') === '1'

  function filter(name: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace: true })
  }

  const filtered = jobs.filter(job =>
    (!stage || job.stage === stage) &&
    (!role || job.role === role) &&
    (!skill || job.skills.includes(skill)) &&
    (!interested || matchesInterests(job, interests.data)),
  )

  return (
    <>
      <section aria-label="지원 현황" className={`panel ${styles.summary}`}>
        <div className={styles.stages}>
          {(['', ...STAGES] as const).map(label => (
            <button type="button" key={label} aria-pressed={stage === label}
              onClick={() => filter('stage', label)}>
              {label || '전체'} <strong>{label ? stages[label] : jobs.length}</strong>
            </button>
          ))}
        </div>
        <div className={styles.deadlines}>
          <span>오늘 마감 <b>{deadlines.today}</b></span>
          <span>내일 이후 마감 <b>{deadlines.upcoming}</b></span>
          <span>마감 지남 <b>{deadlines.expired}</b></span>
        </div>
      </section>

      <div className={styles.toolbar}>
        <button type="button" className="secondary" aria-expanded={open}
          onClick={() => setOpen(!open)}>필터</button>
        {role && <span>{role}</span>}
        {skill && <span>{skill}</span>}
        {interested && <span>관심 조건</span>}
        {(stage || role || skill || interested) && (
          <button type="button" className={styles.reset}
            onClick={() => setParams({}, { replace: true })}>필터 초기화</button>
        )}
      </div>
      {open && (
        <div className={`panel ${styles.filters}`}>
          <label className="field">
            직무
            <select value={role} onChange={event => filter('role', event.target.value)}>
              <option value="">모든 직무</option>
              {[...new Set(jobs.map(job => job.role))].sort().map(value =>
                <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="field">
            기술
            <select value={skill} onChange={event => filter('skill', event.target.value)}>
              <option value="">모든 기술</option>
              {[...new Set(jobs.flatMap(job => job.skills))].sort().map(value =>
                <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="actions">
            <input type="checkbox" checked={interested}
              onChange={event => filter('interested', event.target.checked ? '1' : '')} />
            활성 관심 조건만
          </label>
        </div>
      )}

      {interested && interests.loading ? <Loading label="관심 조건을 불러오는 중…" />
        : interested && interests.error ? (
          <ErrorState message={interests.error} onRetry={interests.reload} />
        ) : !filtered.length ? (
          <EmptyState message="조건에 맞는 공고가 없어요.">
            {interested && <Link to="/interests">관심 설정 확인</Link>}
          </EmptyState>
        ) : (
          <div className={styles.grid}>
            {filtered.map(job => (
              <JobCard key={job.id} job={job} onSaved={onSaved}
                onSkill={value => filter('skill', value)} />
            ))}
          </div>
        )}
    </>
  )
}

export function Jobs() {
  const { data, loading, error, reload, replaceJob } = useJobs()
  return (
    <>
      <title>내 공고 · JobTrack</title>
      <h1>내 공고</h1>
      {loading ? <Loading label="공고를 불러오는 중…" />
        : error ? <ErrorState message={error} onRetry={reload} />
        : !data.length ? (
          <EmptyState message="아직 등록한 공고가 없어요.">
            <Link to="/jobs/new">공고 등록하기 →</Link>
          </EmptyState>
        ) : <JobList jobs={data} onSaved={replaceJob} />}
    </>
  )
}
