import { type FormEvent, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { FormField } from '../components/FormField'
import { Loading } from '../components/Loading'
import { useInterests } from '../hooks/useInterests'
import type { Interest } from '../lib/interests'
import { roleLabel } from '../lib/roles'
import styles from './Interests.module.css'

export function Interests() {
  return (
    <>
      <title>관심 설정 · JobTrack</title>
      <h1>관심 설정</h1>
      <InterestSettings />
    </>
  )
}

function InterestSettings() {
  const { data, loading, error, reload, add, update, remove } = useInterests()
  const [editing, setEditing] = useState<string | null>(null)
  const [role, setRole] = useState('')
  const [field, setField] = useState('')
  const [failure, setFailure] = useState<{ target: string; message: string } | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const roleInput = useRef<HTMLInputElement>(null)

  if (loading) return <Loading label="관심 조건을 불러오는 중…" />
  if (error) return <ErrorState message={error} onRetry={reload} />

  function edit(row?: Interest) {
    setEditing(row?.id ?? null)
    setRole(row?.role ?? '')
    setField(row?.field ?? '')
    setFailure(null)
    roleInput.current?.focus()
  }

  async function change(target: string, action: () => Promise<void>) {
    if (pending) return
    setPending(target)
    setFailure(null)
    try {
      await action()
    } catch {
      setFailure({ target, message: '변경을 저장하지 못했어요. 다시 시도해 주세요.' })
    } finally {
      setPending(null)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = { role: role.trim() || null, field: field.trim() || null }
    if (!input.role && !input.field) {
      setFailure({ target: 'form', message: '직종이나 분야를 하나 이상 입력해 주세요.' })
      return
    }
    void change('form', async () => {
      if (editing) await update(editing, input)
      else await add(input)
      edit()
    })
  }

  function confirmRemoval(id: string) {
    if (window.confirm('이 관심 조건을 삭제할까요? 저장한 공고는 그대로 유지돼요.')) {
      void change(id, () => remove(id))
    }
  }

  return (
    <div className={styles.columns}>
      <form className={`panel ${styles.form}`} onSubmit={submit}>
        <h2>{editing ? '관심 조건 수정' : '새 관심 조건'}</h2>
        <p className="muted">직종과 분야를 모두 입력하면 두 조건에 맞는 공고만 보여요.</p>
        <FormField label="직종">
          <input
            ref={roleInput}
            disabled={Boolean(pending)}
            value={role}
            placeholder="예) 클라우드 엔지니어"
            onChange={event => setRole(event.target.value)}
          />
        </FormField>
        <FormField label="분야">
          <input
            disabled={Boolean(pending)}
            value={field}
            placeholder="예) 인프라 자동화"
            onChange={event => setField(event.target.value)}
          />
        </FormField>
        <small className="muted">
          분야는 기술 태그와 비교해요. 인프라 자동화에는 Terraform, Ansible도 포함돼요.
        </small>
        {failure?.target === 'form' && <p role="alert" className="error">{failure.message}</p>}
        <div className="actions">
          <Button pending={pending === 'form'} disabled={Boolean(pending)}>
            {editing ? '변경 저장' : '조건 추가'}
          </Button>
          {editing && (
            <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => edit()}>
              취소
            </button>
          )}
        </div>
      </form>
      <section className={`panel ${styles.saved}`}>
        <h2>저장한 조건</h2>
        {data.length === 0
          ? <EmptyState message="아직 저장한 관심 조건이 없어요." />
          : <p className="muted">사용 중인 조건 중 하나라도 맞는 공고를 모아 볼 수 있어요.</p>}
        <ul className={styles.list}>
          {data.map(row => (
            <li key={row.id}>
              <span className={row.active ? styles.active : 'muted'}>
                {row.active ? '사용 중' : '일시정지 중'}
              </span>
              {row.role && <p>직종 <strong>{roleLabel(row.role)}</strong></p>}
              {row.field && <p>분야 <strong>{row.field}</strong></p>}
              <fieldset
                className="actions"
                disabled={Boolean(pending || editing)}
                aria-label={[row.role && roleLabel(row.role), row.field].filter(Boolean).join(' · ')}
              >
                <button className="secondary" onClick={() => edit(row)}>수정</button>
                <button
                  className="secondary"
                  onClick={() => change(row.id, () => update(row.id, { active: !row.active }))}
                >
                  {row.active ? '일시정지' : '재개'}
                </button>
                <button className="danger" onClick={() => confirmRemoval(row.id)}>삭제</button>
              </fieldset>
              {pending === row.id && <p role="status">저장 중…</p>}
              {failure?.target === row.id && <p role="alert" className="error">{failure.message}</p>}
            </li>
          ))}
        </ul>
        {data.some(row => row.active) && (
          <Link className="button" to="/jobs?interested=1">조건에 맞는 내 공고 보기</Link>
        )}
      </section>
    </div>
  )
}
