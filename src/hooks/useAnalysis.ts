import { useContext, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import type { AnalysisMode } from '../lib/analysisMode'
import type { Analysis } from '../lib/gap'
import type { Job } from '../lib/jobs'
import { readAnalysis, requestAnalysis, resolveAnalysisMode } from '../providers'
import { ProfileContext } from './useProfile'

type Result = {
  key: string
  data: Analysis | null
  mode: AnalysisMode | null
  error: string | null
  submit?: () => Promise<void>
}

export function useAnalysis({ id, user_id, updated_at }: Job) {
  const owner = useAuth().user?.id
  // Profile saves invalidate recommendations without changing the posting version.
  const saveVersion = useContext(ProfileContext)?.saveVersion ?? 0
  const key = owner && owner === user_id ? [owner, id, updated_at, saveVersion].join('/') : null
  const [state, setState] = useState<Result | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    setState(null)
    if (!key) return
    const current = key
    let active = true
    let submitting = false
    let timer: number | undefined
    let delay = 2000

    function fail(error: string) {
      if (active) setState({ key: current, data: null, mode: null, error })
    }

    async function submit(mode: AnalysisMode) {
      if (!active || submitting) return
      submitting = true
      setState(null)
      try {
        await requestAnalysis(id, updated_at, mode)
        if (active) setRevision(value => value + 1)
      } catch {
        fail('분석을 요청하지 못했어요. 상태를 다시 확인해 주세요.')
      }
    }

    async function load(selected?: AnalysisMode) {
      try {
        const mode = selected ?? await resolveAnalysisMode()
        if (!active) return
        const data = await readAnalysis(id, updated_at, mode)
        if (!active) return
        // Bind the action to the same account, posting version and mode as the notice.
        const canRequest = !data || data.status === 'failed' || data.recommendation_status === 'failed'
        setState({ key: current, data, mode, error: null, submit: canRequest ? () => submit(mode) : undefined })
        if (data?.status === 'pending' || data?.recommendation_status === 'pending') {
          timer = window.setTimeout(() => load(mode), delay)
          delay = Math.min(delay * 2, 30000)
        }
      } catch {
        fail('분석 상태를 불러오지 못했어요. 공고를 새로고침해 주세요.')
      }
    }
    void load()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [key, id, updated_at, revision])

  function reload() {
    setState(null)
    setRevision(value => value + 1)
  }

  const current = state?.key === key ? state : null
  return {
    data: current?.data ?? null,
    mode: current?.mode ?? null,
    loading: Boolean(key && !current),
    error: current?.error ?? null,
    request: () => current?.submit?.(),
    reload,
  }
}
