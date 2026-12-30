import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { Button } from '../components/Button'
import { ErrorState } from '../components/ErrorState'
import { Loading } from '../components/Loading'
import { SkillPathLink } from '../components/SkillComparison'
import { useJobs } from '../hooks/useJobs'
import { useProfile } from '../hooks/useProfile'
import { compareDemand, parseDemand, skillKey, uniqueSkills, type Demand } from '../lib/demand'
import { roleLabel } from '../lib/roles'
import styles from './Skills.module.css'

function useDemand() {
  const [data, setData] = useState<Demand | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        const response = await fetch('/data/demand.json', { signal })
        if (!response.ok) throw new Error()
        const demand = parseDemand(await response.json())
        if (!signal.aborted) setData(demand)
      } catch {
        if (!signal.aborted) setError(true)
      }
    }
    void load()
    return () => controller.abort()
  }, [attempt])

  function reload() {
    setError(false)
    setAttempt(value => value + 1)
  }
  return { data, error, reload }
}

type EditorProps = {
  profile: ReturnType<typeof useProfile>
  suggestions: string[]
}

function SkillEditor({ profile, suggestions }: EditorProps) {
  const { data: owned, recoverable, submission, save } = profile
  const pending = submission?.status === 'pending'
  const location = useLocation()
  const input = useRef<HTMLTextAreaElement>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [status, setStatus] = useState<'editing' | 'saved' | 'failed' | null>(null)
  const failed = status === 'failed' || (status === null && submission?.status === 'failed')
  const value = draft ?? (submission?.skills ?? owned)?.join(', ') ?? ''
  const skills = uniqueSkills(value.split(/[,\n]/))
  const selected = new Set(skills.map(skillKey))
  const extras = recoverable.filter(skill => !selected.has(skillKey(skill)))

  useEffect(() => {
    if (location.hash === '#owned') input.current?.focus()
  }, [location])

  function edit(value: string) {
    setDraft(value)
    setStatus('editing')
  }

  function toggle(name: string) {
    const key = skillKey(name)
    const next = selected.has(key) ? skills.filter(value => skillKey(value) !== key) : [...skills, name]
    edit(next.join(', '))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setStatus('editing')
    try {
      await save(skills)
      setDraft(null)
      setStatus('saved')
    } catch {
      setStatus('failed')
    }
  }

  return (
    <form className={`panel ${styles.editor}`} onSubmit={submit}>
      <div className={styles.heading}>
        <h2><label htmlFor="owned">보유 기술</label></h2>
        <span>{owned === null ? '미입력' : `${owned.length}개 보유`}</span>
      </div>
      <p id="skill-help" className="muted">쉼표로 구분해 입력하거나 기술을 선택하세요. 모든 직무에 적용돼요.</p>
      {extras.length > 0 && (
        <div className={styles.notice}>
          <p>이 탭에만 저장된 기술이 있어요. 가져온 뒤 보유 기술을 저장하면 계정에 추가돼요.</p>
          <p>{extras.join(', ')}</p>
          <Button type="button" disabled={pending} onClick={() => edit([...skills, ...extras].join(', '))}>
            임시 기술 가져오기
          </Button>
        </div>
      )}
      <textarea ref={input} id="owned" rows={2} aria-describedby="skill-help" disabled={pending}
        placeholder="예) AWS, Linux" value={value} onChange={event => edit(event.target.value)} />
      {suggestions.length > 0 && (
        <div className={styles.tags} role="group" aria-label="직무별 기술 선택">
          {(expanded ? suggestions : suggestions.slice(0, 8)).map(skill => (
            <button type="button" key={skill} disabled={pending} aria-pressed={selected.has(skillKey(skill))}
              onClick={() => toggle(skill)}>{skill}</button>
          ))}
          {suggestions.length > 8 && (
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? '접기' : `+${suggestions.length - 8}개 더 보기`}
            </button>
          )}
        </div>
      )}
      {!skills.length && <small className="muted">비워 두고 저장하면 보유 기술이 0개로 기록돼요.</small>}
      <Button pending={pending}>보유 기술 저장</Button>
      {status === 'saved' && <p role="status">보유 기술을 저장했어요.</p>}
      {failed && <p role="alert" className="error">저장하지 못했어요. 다시 시도해 주세요.</p>}
    </form>
  )
}

function Metric({ label, value, unit = '개' }: { label: string; value: number | null; unit?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value === null ? '—' : `${value}${unit}`}</dd>
    </div>
  )
}

function Share({ count, total }: { count: number | null; total?: number }) {
  if (count === null || !total) return <td className="muted">자료 없음</td>
  const percent = Math.round(count / total * 100)
  return (
    <td>
      <div className={styles.share}><strong>{percent}%</strong><span>{count}/{total}</span></div>
      <div className={styles.bar}><div style={{ width: `${percent}%` }} /></div>
    </td>
  )
}

export function Skills() {
  const [params, setParams] = useSearchParams()
  const jobs = useJobs()
  const profile = useProfile()
  const demand = useDemand()
  const marketRoles = demand.data?.roles ?? []
  const savedRoles = [...new Set(jobs.data.map(job => roleLabel(job.role)))]
  const roles = [...new Set([...savedRoles, ...marketRoles.map(row => row.role)])]
  const selected = roleLabel(params.get('role') ?? '')
  const role = selected && roles.includes(selected) ? selected :
    savedRoles.find(name => marketRoles.some(row => row.role === name)) ?? roles[0] ?? ''
  const market = marketRoles.find(row => row.role === role)
  const { rows, total } = compareDemand(jobs.data, role, market)
  const owned = !profile.loading && !profile.error && profile.data ? new Set(profile.data.map(skillKey)) : null
  const ready = !jobs.loading && !jobs.error
  const required = rows.filter(row => row.count > 0)
  const matched = ready && owned && required.length
    ? required.filter(row => owned.has(skillKey(row.skill))).length
    : null
  const sample = demand.data?.source === 'sample'

  return (
    <div className={styles.page}>
      <title>역량 비교 · JobTrack</title>
      <div className={styles.toolbar}>
        <h1>역량 비교</h1>
        {roles.length > 0 && (
          <label className="actions">
            직무
            <select value={role} onChange={event => setParams({ role: event.target.value }, { replace: true })}>
              {roles.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
        )}
      </div>
      <section className={styles.summary} aria-label="선택 직무 요약">
        <dl>
          <Metric label="저장한 공고" value={ready ? total : null} unit="건" />
          <Metric label="요구 기술" value={ready ? required.length : null} />
          <Metric label="그중 보유" value={matched} />
          <Metric label="학습 후보 수" value={matched === null ? null : required.length - matched} />
        </dl>
        <p className="muted">
          {ready && !profile.loading && !profile.error && !owned
            ? '보유 기술을 저장하면 내 공고에서 요구하는 기술 중 학습 후보를 확인할 수 있어요.'
            : '내 공고에서 요구하는 기술 중 아직 보유하지 않은 기술을 학습 후보로 표시해요.'}
        </p>
        <SkillPathLink role={role} />
      </section>
      <div className={styles.columns}>
        {profile.loading ? <Loading label="보유 기술을 불러오는 중…" />
          : profile.error ? <ErrorState message={profile.error} onRetry={profile.reload} />
          : <SkillEditor profile={profile} suggestions={rows.map(row => row.skill)} />}
        {jobs.loading ? <Loading label="공고를 불러오는 중…" />
          : jobs.error ? <ErrorState message={jobs.error} onRetry={jobs.reload} />
          : (
            <section className={`panel ${styles.results}`}>
              <h2>기술별 수요</h2>
              {demand.error ? <ErrorState message="직무별 비교 자료를 불러오지 못했어요." onRetry={demand.reload} />
                : !demand.data ? <Loading label="직무별 비교 자료를 불러오는 중…" />
                : !market ? <p className="muted">이 직무는 비교할 시장 자료가 없어요.</p>
                : sample ? <p className={styles.notice}>비교 예시는 가상 자료예요. 내 공고는 저장한 기록으로 계산해요.</p>
                : <p className="muted">SkillPath · {demand.data.backup_date} 백업 기준의 과거 집계예요.</p>}
              {!total ? (
                <p>이 직무에 저장한 공고가 없어요. <Link to="/jobs/new">공고 등록하기 →</Link></p>
              ) : !required.length ? (
                <p>내 공고에 요구 기술을 입력하면 비교할 수 있어요. <Link to="/jobs">내 공고 보기 →</Link></p>
              ) : (
                <p className="muted">기술명을 선택하면 해당 태그가 있는 내 공고를 볼 수 있어요.</p>
              )}
              {rows.length > 0 && (
                <table aria-label="직무별 기술 수요 비교">
                  <thead>
                    <tr><th>요구 기술</th><th>내 공고</th><th>{sample ? '비교 예시' : 'SkillPath'}</th></tr>
                  </thead>
                  <tbody>
                    {rows.map(({ skill, count, market: postings }) => (
                      <tr key={skill}>
                        <th scope="row">
                          {count ? <Link to={`/jobs?${new URLSearchParams({ role, skill })}`}>{skill}</Link> : skill}
                          {owned?.has(skillKey(skill)) ? <small>보유</small>
                            : owned && count > 0 && <small className={styles.candidate}>학습 후보</small>}
                        </th>
                        <Share count={count} total={total} />
                        <Share count={postings} total={market?.total_postings} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}
      </div>
    </div>
  )
}
