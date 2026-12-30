import { useId } from 'react'
import { Link } from 'react-router'
import { useAnalysis } from '../hooks/useAnalysis'
import { useProfile } from '../hooks/useProfile'
import { workerEnabled, type AnalysisMode } from '../lib/analysisMode'
import { skillKey, uniqueSkills } from '../lib/demand'
import { compareSkills, exceedsLocalLimit, type Analysis, type ComparedSkill, type Course } from '../lib/gap'
import type { Job } from '../lib/jobs'
import { supportedRole } from '../lib/roles'
import { ErrorState } from './ErrorState'
import { Loading } from './Loading'
import styles from './SkillComparison.module.css'

type Match = Pick<ComparedSkill, 'normalized' | 'owned'> & { evidence?: string }

export function SkillPathLink({ role }: { role: string }) {
  const hint = useId()
  const url = new URL('https://skillpath.ilhyeon.com/')
  const supported = supportedRole(role)
  if (supported) url.searchParams.set('job', supported.code)

  return (
    <div className={styles.consultation}>
      <a href={url.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
        aria-describedby={hint}>
        SkillPath에서 학습 상담 <span aria-hidden="true">↗</span>
      </a>
      <span id={hint} className="muted">새 창에서 별도 로그인과 사용자 인증이 필요해요.</span>
    </div>
  )
}

function RequirementGroup({ label, skills }: { label: string; skills: Match[] }) {
  if (!skills.length) return <h3 className={styles.none}>{label} <span>요건 없음</span></h3>
  const configured = skills[0].owned !== null
  const matched = skills.filter(skill => skill.owned).length
  return (
    <div className={styles.group}>
      <div className={styles.score}>
        <h3>{label} <span>{configured ? matched + '/' + skills.length : skills.length + '개'}</span></h3>
        {configured && (
          <div className={styles.track} aria-hidden="true">
            <div style={{ width: `${100 * matched / skills.length}%` }} />
          </div>
        )}
      </div>
      <ul>
        {skills.map(skill => (
          <li key={skill.normalized}>
            <div className="actions">
              <strong>{skill.normalized}</strong>
              {skill.owned !== null && (
                <span className={skill.owned ? styles.owned : styles.missing}>
                  {skill.owned ? '보유' : '미보유'}
                </span>
              )}
            </div>
            {skill.evidence && <p className="muted">{skill.evidence}</p>}
          </li>
        ))}
      </ul>
    </div>
  )
}

function CourseLink({ course }: { course: Course }) {
  const { title, url } = course
  const link = URL.canParse(url) && new URL(url)
  if (!link || link.protocol !== 'https:' || link.host !== 'skillbuilder.aws' || link.username || link.password) {
    return null
  }
  return (
    <a className="button secondary" href={link.href} target="_blank" rel="noopener noreferrer"
      aria-label={`${title} 교육과정 열기 (새 창)`}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none">
        <path d="M11 3h6v6M17 3l-8 8M7 4H3v13h13v-4"
          stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      교육과정 열기
    </a>
  )
}

function Recommendations({ data, missing, retry }: {
  data: Analysis
  missing: ComparedSkill[]
  retry: () => void
}) {
  const status = data.recommendation_status
  if (status === 'failed') return <ErrorState message="과정 추천 실패" onRetry={retry} />
  if (status === 'unsupported') return <p className="muted">과정 추천을 지원하지 않는 직무예요.</p>
  if (status === 'pending') return <Loading label="과정을 찾는 중…" />
  const gaps = new Set(missing.map(skill => skillKey(skill.normalized)))
  const courses = data.courses.filter(course => gaps.has(skillKey(course.skill)))
  if (status !== 'ready' || !courses.length) {
    return <p className="muted">현재 추천할 과정이 없어요.</p>
  }

  return (
    <ol className={styles.courses}>
      {courses.map((course, index) => (
        <li key={course.step} className="panel">
          <span className={styles.step}>{index + 1}단계 · {course.skill}</span>
          <h4>{course.title}</h4>
          <p className="muted">{course.reason}</p>
          <CourseLink course={course} />
        </li>
      ))}
    </ol>
  )
}

function analysisNotice(mode: AnalysisMode) {
  if (mode === 'live') return '본문과 추천에 필요한 부족 기술을 AWS Bedrock에서 처리해요.'
  if (mode === 'local') {
    return '공고 본문을 개인 GPU 서버로 보내 AI가 분석해요. 교육과정은 서버에 저장된 과정 목록에서 추천해요.'
  }
  return 'SkillPath 모의 분석으로 서버에서 처리해요.'
}

function AnalysisResults({ job }: { job: Job }) {
  const { data, mode, loading, error, reload, request } = useAnalysis(job)
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!mode || loading) return <Loading label="분석 결과를 불러오는 중…" />
  if (mode === 'local' && data?.status !== 'ready' && exceedsLocalLimit(job.text)) {
    return (
      <p role="alert" className="error">
        개인 GPU 분석은 안내 문구를 포함해 25,000자까지 가능해요. 공고 본문을 줄여 주세요.{' '}
        <Link to={`/jobs/${job.id}/edit`}>공고 수정</Link>
      </p>
    )
  }
  if (!data) {
    return (
      <div className={styles.request}>
        <div>
          <strong>필수·우대 기술을 추출하고 내 보유 기술에 맞는 AWS 과정을 찾아요.</strong>
          <p>{analysisNotice(mode)}</p>
          <p className="muted">
            분석 권한이 있는 본문만 요청해 주세요. 본문 수정 시 다시 분석하며 개인 메모는 전송하지 않아요.
          </p>
        </div>
        <button type="button" onClick={request}>분석 요청</button>
      </div>
    )
  }
  if (data.status === 'failed') return <ErrorState message={`공고 분석 실패. ${analysisNotice(mode)}`} onRetry={request} />
  const comparison = compareSkills(data)
  if (!comparison) return <Loading label="분석 대기 중이에요. 이 화면을 나중에 다시 열어도 돼요." />
  const { required, preferred, uncertain } = comparison
  const missing = [...required, ...preferred].filter(skill => skill.owned === false)
  const badge = data.mode === 'sample' ? 'SkillPath 모의 분석·추천'
    : data.mode === 'local' ? '개인 GPU 서버 · AI 분석' : null
  return (
    <>
      {(badge || data.owned_skills === null || missing.length > 0) && (
        <div className={styles.highlights}>
          {badge && <span className={styles.modeBadge}>{badge}</span>}
          {data.owned_skills === null && <strong>보유 기술 입력 필요</strong>}
          {missing.length > 0 && (
            <p><strong>먼저 채울 기술</strong> {missing.map(skill => skill.normalized).join(', ')}</p>
          )}
        </div>
      )}
      <div className={styles.groups}>
        <RequirementGroup label="필수" skills={required} />
        <RequirementGroup label="우대" skills={preferred} />
      </div>
      {uncertain.length > 0 && (
        <details className={styles.uncertain}>
          <summary>분류 불확실 {uncertain.length}개 · 비교와 추천에서 제외</summary>
          <ul>
            {uncertain.map(skill => (
              <li key={skill.normalized}>
                <strong>{skill.normalized}</strong>
                <p className="muted">{skill.evidence}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.owned_skills !== null && (
        <div className={styles.recommendations}>
          <h3>AWS Skill Builder 추천 순서</h3>
          {data.recommendations_stale && (
            <div className="actions">
              <span>추천 기준이 바뀌었어요. 기존 추출 결과로 보유 기술을 비교하고 추천을 다시 계산할 수 있어요.</span>
              <button type="button" onClick={request}>추천 갱신</button>
            </div>
          )}
          {!(data.recommendations_stale && data.canonical_owned_skills === null) && (
            <Recommendations data={data} missing={missing} retry={request} />
          )}
        </div>
      )}
    </>
  )
}

function TagComparison({ job }: { job: Job }) {
  const { data, loading, error, reload } = useProfile()
  const tags = uniqueSkills(job.skills)
  if (!tags.length) return <p className="muted">공고 수정에서 요구 기술을 등록하면 비교할 수 있어요.</p>
  if (loading) return <Loading label="보유 기술을 불러오는 중…" />
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!data) return <p className="muted">보유 기술을 저장하면 이 공고의 기술 태그와 비교할 수 있어요.</p>
  const owned = new Set(data.map(skillKey))
  const matches = tags.map(normalized => ({ normalized, owned: owned.has(skillKey(normalized)) }))
  return (
    <>
      <p className="muted">등록된 기술 태그를 기준으로 비교해요. 필수·우대 조건은 공고 본문에서 확인하세요.</p>
      <RequirementGroup label="보유 기술" skills={matches} />
    </>
  )
}

export function SkillComparison({ job }: { job: Job }) {
  return (
    <section id="compare" className={styles.comparison} aria-label="공고별 역량 비교">
      <div className={styles.heading}>
        <h2>공고별 역량 비교</h2>
        <Link to={`/skills?role=${encodeURIComponent(job.role)}`}>
          보유 기술 관리 <span aria-hidden="true">→</span>
        </Link>
      </div>
      {!workerEnabled ? <TagComparison job={job} /> : job.text.trim() ? <AnalysisResults job={job} /> : (
        <p className="muted">공고 수정에서 본문을 입력하면 요구 기술을 분석할 수 있어요.</p>
      )}
      <SkillPathLink role={job.role} />
    </section>
  )
}
