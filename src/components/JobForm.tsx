import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useTodayKst } from '../hooks/useJobs'
import { getJob, type Job, type JobInput } from '../lib/jobs'
import { Button } from './Button'
import { DeadlineBadge } from './DeadlineBadge'
import { FormField } from './FormField'
import { StageSelect } from './StageSelect'
import styles from './JobForm.module.css'

type Props = {
  initialValue?: undefined
  onSubmit: (input: JobInput, signal: AbortSignal) => Promise<Job>
} | {
  initialValue: Job
  onSubmit: (patch: Partial<JobInput>) => Promise<Job>
}

type Errors = Partial<Record<'company' | 'title' | 'role' | 'url', string>>

export const fieldNames = {
  company: '회사명', title: '공고명', role: '직무', industry: '산업',
  career: '경력', region: '지역', url: '원문 URL', posted_at: '게시일',
  deadline: '마감일', stage: '지원 단계', is_starred: '중요 표시',
  skills: '요구 기술', text: '공고 본문', memo: '개인 메모',
} satisfies Record<keyof JobInput, string>

const required = ['company', 'title', 'role'] as const

export function isJobUrl(value: string) {
  if (/\s/.test(value) || !/^https?:\/\//i.test(value)) return false
  try {
    const url = new URL(value)
    return Boolean(url.hostname)
  } catch {
    return false
  }
}

function validate(input: JobInput): Errors {
  const errors: Errors = {}
  for (const key of required) {
    if (!input[key]) errors[key] = `${fieldNames[key]} 항목을 입력해 주세요.`
  }
  if (input.url && !isJobUrl(input.url)) {
    errors.url = 'http:// 또는 https://로 시작하는 올바른 주소를 입력해 주세요.'
  }
  return errors
}

export function JobForm({ initialValue, onSubmit }: Props) {
  const navigate = useNavigate()
  const today = useTodayKst()
  const [draft, setDraft] = useState(() => ({
    company: initialValue?.company ?? '',
    title: initialValue?.title ?? '',
    role: initialValue?.role ?? '',
    industry: initialValue?.industry ?? '',
    career: initialValue?.career ?? '',
    region: initialValue?.region ?? '',
    posted_at: initialValue?.posted_at ?? '',
    deadline: initialValue?.deadline ?? '',
    url: initialValue?.url ?? '',
    text: initialValue?.text ?? '',
    memo: initialValue?.memo ?? '',
    stage: initialValue?.stage ?? '관심',
    skills: initialValue?.skills.join(', ') ?? '',
    is_starred: initialValue?.is_starred ?? false,
  }))
  const original = useRef(draft)
  const lastEdit = useRef<{ draft: typeof draft; fields: (keyof JobInput)[] } | null>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  function field(key: Exclude<keyof JobInput, 'is_starred' | 'stage'>) {
    return {
      name: key,
      value: draft[key],
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setDraft({ ...draft, [key]: event.target.value })
        if (key in errors) setErrors({ ...errors, [key]: undefined })
      },
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current) return
    const input: JobInput = {
      ...draft,
      company: draft.company.trim(),
      title: draft.title.trim(),
      role: draft.role.trim(),
      url: draft.url.trim() || null,
      industry: draft.industry.trim() || null,
      career: draft.career.trim() || null,
      region: draft.region.trim() || null,
      posted_at: draft.posted_at || null,
      deadline: draft.deadline || null,
      skills: [...new Set(draft.skills.split(',').map(skill => skill.trim()).filter(Boolean))],
    }
    const issues = validate(input)
    setErrors(issues)
    setFailed(false)
    const firstError = Object.keys(issues)[0]
    if (firstError) {
      const invalid = event.currentTarget.elements.namedItem(firstError)
      if (invalid instanceof HTMLElement) invalid.focus()
      return
    }

    const controller = new AbortController()
    request.current = controller
    setPending(true)
    try {
      let job: Job
      if (initialValue) {
        // Resolve only the last uncertain write and edits made since then.
        // A failed lookup must not replace the retry snapshot.
        const previous = lastEdit.current
        const latest = previous ? await getJob(initialValue.id) : initialValue
        controller.signal.throwIfAborted()
        if (!latest || latest.user_id !== initialValue.user_id) throw new Error('Job unavailable')
        const baseline = previous?.draft ?? original.current
        const fields = new Set(previous?.fields)
        for (const key of Object.keys(draft) as (keyof JobInput)[]) {
          if (draft[key] !== baseline[key]) fields.add(key)
        }
        const patch: Partial<JobInput> = {}
        for (const key of fields) {
          const value = draft[key] === original.current[key] ? initialValue[key] : input[key]
          if (JSON.stringify(value) !== JSON.stringify(latest[key])) {
            Object.assign(patch, { [key]: value })
          }
        }
        const sent = Object.keys(patch) as (keyof JobInput)[]
        if (sent.length) {
          lastEdit.current = { draft, fields: sent }
          job = await onSubmit(patch)
        } else {
          job = latest
        }
      } else {
        job = await onSubmit(input, controller.signal)
      }
      if (!controller.signal.aborted) navigate(`/jobs/${job.id}`, { replace: true })
    } catch {
      if (!controller.signal.aborted) {
        setFailed(true)
        setPending(false)
        request.current = null
      }
    }
  }

  return (
    <form className="panel" onSubmit={save} noValidate>
      <fieldset className={styles.fields} disabled={pending}>
        <legend>공고 정보</legend>
        {required.map(key => (
          <FormField key={key} label={`${fieldNames[key]} *`} error={errors[key]}>
            <input {...field(key)} required aria-invalid={!!errors[key]} />
          </FormField>
        ))}
        {(['industry', 'region', 'career'] as const).map(key => (
          <FormField key={key} label={fieldNames[key]}>
            <input {...field(key)} />
          </FormField>
        ))}
        <FormField label={fieldNames.url} error={errors.url}>
          <input type="url" {...field('url')} aria-invalid={!!errors.url} placeholder="https://" />
        </FormField>
        <FormField label={fieldNames.skills}>
          <input {...field('skills')} placeholder="쉼표로 구분 (AWS, Linux)" />
        </FormField>
        <FormField label={fieldNames.posted_at}>
          <input type="date" {...field('posted_at')} />
        </FormField>
        <div className={styles.deadline}>
          <FormField label={fieldNames.deadline}>
            <input type="date" {...field('deadline')} />
          </FormField>
          <DeadlineBadge today={today} deadline={draft.deadline || null} />
        </div>
        <div className={styles.wide}>
          <FormField label={fieldNames.text}>
            <textarea rows={6} {...field('text')} />
          </FormField>
        </div>
      </fieldset>
      <fieldset className={styles.fields} disabled={pending}>
        <legend>지원 관리</legend>
        <FormField label={fieldNames.stage}>
          <StageSelect value={draft.stage} onChange={stage => setDraft({ ...draft, stage })} />
        </FormField>
        <label className={styles.star}>
          <input type="checkbox" checked={draft.is_starred}
            onChange={event => setDraft({ ...draft, is_starred: event.target.checked })} />
          {fieldNames.is_starred}
        </label>
        <div className={styles.wide}>
          <FormField label={fieldNames.memo}>
            <textarea rows={3} {...field('memo')} />
          </FormField>
        </div>
      </fieldset>
      {failed && (
        <p role="alert" className="error">
          저장 결과를 확인할 수 없어요. 연결을 확인한 뒤 저장을 다시 눌러 주세요.
        </p>
      )}
      <div className="actions">
        <Button pending={pending}>저장</Button>
        {initialValue
          ? <Link to=".." relative="path" className="button secondary">상세로 돌아가기</Link>
          : <Link to="/jobs" className="button secondary">내 공고로 돌아가기</Link>}
      </div>
    </form>
  )
}
