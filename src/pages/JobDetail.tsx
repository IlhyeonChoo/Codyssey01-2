import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { DeadlineBadge } from '../components/DeadlineBadge'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { isJobUrl } from '../components/JobForm'
import styles from '../components/JobForm.module.css'
import { Loading } from '../components/Loading'
import { SkillTag } from '../components/SkillTag'
import { StageSelect } from '../components/StageSelect'
import { useJob, useTodayKst } from '../hooks/useJobs'
import { deleteJob, updateJob, type Job, type Stage } from '../lib/jobs'

function Details({ initial }: { initial: Job }) {
  const navigate = useNavigate()
  const today = useTodayKst()
  const [job, setJob] = useState(initial)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const active = useRef(true)

  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  async function changeStage(stage: Stage) {
    setPending(true)
    setError('')
    try {
      setJob(await updateJob(job.id, { stage }))
    } catch {
      setError('단계를 변경하지 못했어요. 다시 선택해 주세요.')
    } finally {
      setPending(false)
    }
  }

  async function remove() {
    if (!window.confirm(`‘${job.title}’ 공고를 삭제할까요? 삭제하면 되돌릴 수 없어요.`)) return
    setPending(true)
    setError('')
    try {
      await deleteJob(job.id)
      if (active.current) navigate('/jobs', { replace: true })
    } catch {
      setError('공고를 삭제하지 못했어요. 다시 시도해 주세요.')
      setPending(false)
    }
  }

  return (
    <article className={`panel ${styles.detail}`}>
      <div className={styles.summary}>
        <div>
          <p className="muted">{job.company}</p>
          <h2>{job.is_starred && <span aria-label="중요">★ </span>}{job.title}</h2>
        </div>
        <DeadlineBadge today={today} deadline={job.deadline} />
      </div>
      <div className="actions">
        <span>지원 단계</span>
        <StageSelect value={job.stage} onChange={changeStage} disabled={pending} />
        {pending && <span role="status">처리 중…</span>}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <dl>
        <dt>직무</dt><dd>{job.role}</dd>
        <dt>산업</dt><dd>{job.industry || '미입력'}</dd>
        <dt>경력</dt><dd>{job.career || '미입력'}</dd>
        <dt>지역</dt><dd>{job.region || '미입력'}</dd>
        <dt>게시일</dt><dd>{job.posted_at || '미입력'}</dd>
        <dt>마감일</dt><dd>{job.deadline || '미정'}</dd>
      </dl>
      {job.skills.length > 0 && (
        <div className="actions">
          {job.skills.map(skill => (
            <SkillTag key={skill} skill={skill}
              onSelect={value => navigate(`/jobs?skill=${encodeURIComponent(value)}`)} />
          ))}
        </div>
      )}
      {job.url && isJobUrl(job.url) && (
        <a className={styles.source} href={job.url} target="_blank" rel="noopener noreferrer">
          공고 원문 보기 ↗
        </a>
      )}
      <section>
        <h3>공고 본문</h3>
        <p>{job.text || '등록한 본문이 없어요.'}</p>
      </section>
      <section>
        <h3>개인 메모</h3>
        <p>{job.memo || '작성한 메모가 없어요.'}</p>
      </section>
      <div className="actions">
        <Link className="button" to="edit">공고 수정</Link>
        <Link className="button secondary" to="/jobs">내 공고로 돌아가기</Link>
        <button type="button" className="danger" onClick={remove} disabled={pending}>삭제</button>
      </div>
    </article>
  )
}

export function JobDetail() {
  const { id = '' } = useParams()
  const { data: job, loading, error, reload } = useJob(id)

  return (
    <>
      <title>공고 상세 · JobTrack</title>
      <h1>공고 상세</h1>
      {loading ? <Loading label="공고를 불러오는 중…" />
        : error ? <ErrorState message={error} onRetry={reload} />
        : job ? <Details key={job.id} initial={job} />
        : (
          <EmptyState message="공고를 찾을 수 없어요.">
            <Link to="/jobs">내 공고로 돌아가기</Link>
          </EmptyState>
        )}
    </>
  )
}
