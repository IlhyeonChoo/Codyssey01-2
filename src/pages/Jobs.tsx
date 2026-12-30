import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { JobCard } from '../components/JobCard'
import { Loading } from '../components/Loading'
import { useInterests } from '../hooks/useInterests'
import { useJobs, useTodayKst } from '../hooks/useJobs'
import { skillKey, uniqueSkills } from '../lib/demand'
import { matchesInterests } from '../lib/interests'
import { STAGES, type Job } from '../lib/jobs'
import { summarizeJobs } from '../lib/summary'
import { roleLabel } from '../lib/roles'
import styles from './Jobs.module.css'

type JobListProps = { jobs: Job[]; onSaved: (job: Job) => void }

function JobList({ jobs, onSaved }: JobListProps) {
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState(false)
  const interests = useInterests()
  const today = useTodayKst()
  const { stages, deadlines } = useMemo(() => summarizeJobs(jobs, today), [jobs, today])
  const undated = jobs.length - deadlines.today - deadlines.upcoming - deadlines.expired
  const stage = params.get('stage') ?? ''
  const role = roleLabel(params.get('role') ?? '')
  const skills = useMemo(() => uniqueSkills(jobs.flatMap(job => job.skills)).sort(), [jobs])
  const requested = params.get('skill') ?? ''
  const skill = skills.find(name => skillKey(name) === skillKey(requested)) ?? requested
  const interested = params.get('interested') === '1'

  function filter(name: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace: true })
  }

  const filtered = jobs.filter(job =>
    (!stage || job.stage === stage) &&
    (!role || roleLabel(job.role) === role) &&
    (!skill || job.skills.some(name => skillKey(name) === skillKey(skill))) &&
    (!interested || matchesInterests(job, interests.data)),
  )

  return (
    <>
      <section aria-label="지원 현황">
        <div className={styles.stages}>
          {(['', ...STAGES] as const).map(label => (
            <button type="button" key={label} aria-pressed={stage === label}
              onClick={() => filter('stage', label)}>
              <span>{label || '전체'}</span> <strong>{label ? stages[label] : jobs.length}</strong>
            </button>
          ))}
        </div>
        <div className={styles.deadlines}>
          <span>오늘 마감 <b>{deadlines.today}</b></span>
          <span>내일 이후 마감 <b>{deadlines.upcoming}</b></span>
          <span>마감 지남 <b>{deadlines.expired}</b></span>
          <span>마감 미정 <b>{undated}</b></span>
        </div>
      </section>

      <div className={styles.toolbar}>
        <button type="button" className="secondary" aria-expanded={open}
          aria-controls={open ? 'job-filters' : undefined} onClick={() => setOpen(!open)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M3 7h6m4 0h8M3 17h10m4 0h4" />
            <circle cx="11" cy="7" r="2" /><circle cx="15" cy="17" r="2" />
          </svg>
          필터
        </button>
        {role && <span>{role}</span>}
        {skill && <span>{skill}</span>}
        {interested && <span>관심 조건</span>}
        {(stage || role || skill || interested) && (
          <button type="button" className={styles.reset}
            onClick={() => setParams({}, { replace: true })}>필터 초기화</button>
        )}
        {!(interested && (interests.loading || interests.error)) && (
          <output>공고 <strong>{filtered.length}</strong>건</output>
        )}
      </div>
      {open && (
        <div id="job-filters" className={`panel ${styles.filters}`}>
          <label className="field">
            직무
            <select value={role} onChange={event => filter('role', event.target.value)}>
              <option value="">모든 직무</option>
              {[...new Set(jobs.map(job => roleLabel(job.role)))].sort().map(value =>
                <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="field">
            기술
            <select value={skill} onChange={event => filter('skill', event.target.value)}>
              <option value="">모든 기술</option>
              {skills.map(value =>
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
              <JobCard key={job.id} job={job} onSaved={onSaved} selectedSkill={skill}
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
    <div className={styles.page}>
      <title>내 공고 · JobTrack</title>
      <h1>내 공고</h1>
      {loading ? <Loading label="공고를 불러오는 중…" />
        : error ? <ErrorState message={error} onRetry={reload} />
        : !data.length ? (
          <EmptyState message="아직 등록한 공고가 없어요.">
            <Link to="/jobs/new">공고 등록하기 →</Link>
          </EmptyState>
        ) : <JobList jobs={data} onSaved={replaceJob} />}
    </div>
  )
}
