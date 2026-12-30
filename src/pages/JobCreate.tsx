import { useRef } from 'react'
import { useAuth } from '../auth/AuthContext'
import { fieldNames, JobForm } from '../components/JobForm'
import { createJob, getJobByPostingId, updateJob, type JobInput } from '../lib/jobs'

export function JobCreate() {
  const { user } = useAuth()
  const postingId = useRef<string | null>(null)

  async function save(input: JobInput, signal: AbortSignal) {
    if (!user) throw new Error('Login required')
    // An earlier insert may have succeeded even when no response arrived.
    const existing = postingId.current ? await getJobByPostingId(postingId.current, user.id) : null
    signal.throwIfAborted()
    postingId.current ??= `manual-${crypto.randomUUID()}`
    const saved = existing ?? await createJob(input, postingId.current, user.id)
    signal.throwIfAborted()

    const changes = (Object.keys(input) as (keyof JobInput)[])
      .filter(key => JSON.stringify(input[key]) !== JSON.stringify(saved[key]))
      .map(key => fieldNames[key])
    if (changes.length && window.confirm(
      `저장된 공고와 다른 항목이 있어요.\n${changes.join(', ')}\n` +
      '지금 입력한 값으로 수정할까요? 취소하면 저장된 공고로 이동합니다.',
    )) {
      return updateJob(saved.id, input)
    }
    return saved
  }

  return (
    <>
      <title>공고 등록 · JobTrack</title>
      <h1>공고 등록</h1>
      <JobForm onSubmit={save} />
    </>
  )
}
