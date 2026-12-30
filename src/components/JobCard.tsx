import { useState } from 'react'
import { Link } from 'react-router'
import { updateJob, type Job } from '../lib/jobs'
import { DeadlineBadge } from './DeadlineBadge'
import { SkillTag } from './SkillTag'
import { StageSelect } from './StageSelect'
import styles from './JobCard.module.css'

type JobCardProps = {
  job: Job
  onSaved: (updated: Job) => void
  onSkill: (skill: string) => void
}

export function JobCard({ job, onSaved, onSkill }: JobCardProps) {
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  async function save(patch: Partial<Pick<Job, 'stage' | 'is_starred'>>) {
    setSaving(true)
    setFailed(false)
    try {
      onSaved(await updateJob(job.id, patch))
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className={`panel ${styles.card}`}>
      <div className={styles.row}>
        <button type="button" className={styles.star} aria-label={`${job.title} 중요 표시`}
          aria-pressed={job.is_starred} disabled={saving}
          onClick={() => save({ is_starred: !job.is_starred })}>
          {job.is_starred ? '★' : '☆'}
        </button>
        <span className={styles.company}>{job.company}</span>
        <DeadlineBadge deadline={job.deadline} />
      </div>
      <h2><Link to={`/jobs/${job.id}`}>{job.title}</Link></h2>
      <div className="muted">{[job.role, job.region, job.career].filter(Boolean).join(' · ')}</div>
      <div className={styles.skills}>
        {job.skills.map(skill => <SkillTag key={skill} skill={skill} onSelect={onSkill} />)}
      </div>
      <div className={styles.row}>
        <StageSelect value={job.stage} onChange={stage => save({ stage })} disabled={saving} />
        {saving && <span role="status">저장 중…</span>}
        <Link className={styles.details} to={`/jobs/${job.id}`}>상세 보기 →</Link>
      </div>
      {failed && <p role="alert" className="error">변경을 저장하지 못했어요. 다시 시도해 주세요.</p>}
    </article>
  )
}
