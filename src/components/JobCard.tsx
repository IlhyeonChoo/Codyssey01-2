import { useId, useState } from 'react'
import { Link } from 'react-router'
import { skillKey } from '../lib/demand'
import { updateJob, type Job } from '../lib/jobs'
import { DeadlineBadge } from './DeadlineBadge'
import { SkillTag } from './SkillTag'
import { StageSelect } from './StageSelect'
import { roleLabel } from '../lib/roles'
import styles from './JobCard.module.css'

type JobCardProps = {
  job: Job
  onSaved: (updated: Job) => void
  onSkill: (skill: string) => void
  selectedSkill?: string
}

const visibleTagCount = 8

export function JobCard({ job, onSaved, onSkill, selectedSkill = '' }: JobCardProps) {
  const titleId = useId()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const selected = selectedSkill && job.skills.find(tag => skillKey(tag) === skillKey(selectedSkill))
  const tags = expanded ? job.skills : job.skills.slice(0, visibleTagCount)
  if (!expanded && selected && !tags.includes(selected)) tags[visibleTagCount - 1] = selected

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
    <article className={`panel ${styles.card}`} aria-labelledby={titleId}>
      <div className={styles.row}>
        <button type="button" className={styles.star} aria-label={`${job.title} 중요 표시`}
          aria-pressed={job.is_starred} disabled={saving}
          title={job.is_starred ? '중요 표시 해제' : '중요 표시'}
          onClick={() => save({ is_starred: !job.is_starred })}>
          <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24"
            stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"
            fill={job.is_starred ? 'currentColor' : 'none'}>
            <path d="m12 2 3.1 6.4 7.1 1-5.1 5 1.2 7L12 18l-6.3 3.4 1.2-7-5.1-5 7.1-1z" />
          </svg>
        </button>
        <span className={styles.company}>{job.company}</span>
        <DeadlineBadge deadline={job.deadline} showDate />
      </div>
      <h2 id={titleId}><Link to={`/jobs/${job.id}`}>{job.title}</Link></h2>
      <div className={styles.meta}>
        {[roleLabel(job.role), job.region, job.career].filter(Boolean).join(' · ')}
      </div>
      {tags.length > 0 && (
        <div className={styles.skills}>
          {tags.map(skill => (
            <SkillTag key={skill} skill={skill} onSelect={onSkill} selected={selected === skill} />
          ))}
          {job.skills.length > visibleTagCount && (
            <button type="button" className={styles.more} aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}>
              {expanded ? '기술 접기' : `+${job.skills.length - visibleTagCount}개 더 보기`}
            </button>
          )}
        </div>
      )}
      <div className={styles.footer}>
        <StageSelect value={job.stage} onChange={stage => save({ stage })} disabled={saving}
          describedBy={titleId} />
        <Link className={styles.details} aria-describedby={titleId} to={`/jobs/${job.id}`}>
          상세 보기 →
        </Link>
      </div>
      {saving && <span role="status" className={styles.saving}>저장 중…</span>}
      {failed && <p role="alert" className="error">변경을 저장하지 못했어요. 다시 시도해 주세요.</p>}
    </article>
  )
}
