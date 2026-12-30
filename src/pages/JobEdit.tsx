import { Link, useParams } from 'react-router'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { JobForm } from '../components/JobForm'
import { Loading } from '../components/Loading'
import { useJob } from '../hooks/useJobs'
import { updateJob } from '../lib/jobs'

export function JobEdit() {
  const { id = '' } = useParams()
  const { data: job, loading, error, reload } = useJob(id)

  return (
    <>
      <title>공고 수정 · JobTrack</title>
      <h1>공고 수정</h1>
      {loading ? <Loading label="공고를 불러오는 중…" />
        : error ? <ErrorState message={error} onRetry={reload} />
        : job ? (
          <JobForm key={job.id} initialValue={job} onSubmit={input => updateJob(job.id, input)} />
        ) : (
          <EmptyState message="공고를 찾을 수 없어요.">
            <Link to="/jobs">내 공고로 돌아가기</Link>
          </EmptyState>
        )}
    </>
  )
}
