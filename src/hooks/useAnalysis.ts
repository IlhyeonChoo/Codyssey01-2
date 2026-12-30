import { useContext, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import type { Analysis } from '../lib/gap'
import type { Job } from '../lib/jobs'
import { readAnalysis, requestAnalysis } from '../providers'
import { ProfileContext } from './useProfile'

type Result = { key: string; data: Analysis | null; error: string | null }

export function useAnalysis({ id, user_id, updated_at }: Job) {
  const owner = useAuth().user?.id
  // Profile saves invalidate recommendations without changing the posting version.
  const saveVersion = useContext(ProfileContext)?.saveVersion ?? 0
  const key = owner && owner === user_id ? [owner, id, updated_at, saveVersion].join('/') : null
  const [state, setState] = useState<Result | null>(null)
  const [revision, setRevision] = useState(0)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!key) return
    let active = true
    let timer: number | undefined
    let delay = 2000
    async function load(current: string) {
      try {
        const data = await readAnalysis(id, updated_at)
        if (!active) return
        setState({ key: current, data, error: null })
        if (data?.status === 'pending' || data?.recommendation_status === 'pending') {
          timer = window.setTimeout(() => load(current), delay)
          delay = Math.min(delay * 2, 30000)
        }
      } catch {
        if (active) setState({ key: current, data: null, error: '분석 상태를 불러오지 못했어요. 공고를 새로고침해 주세요.' })
      }
    }
    void load(key)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [key, id, updated_at, revision])

  function reload() {
    setState(null)
    setRevision(value => value + 1)
  }

  async function request() {
    if (!key || submitting) return
    setSubmitting(true)
    try {
      await requestAnalysis(id, updated_at)
      reload()
    } catch {
      setState(previous => previous?.key === key
        ? { key, data: null, error: '분석을 요청하지 못했어요. 상태를 다시 확인해 주세요.' }
        : previous)
    } finally {
      setSubmitting(false)
    }
  }

  const current = state?.key === key && !submitting ? state : null
  return { data: current?.data ?? null, loading: Boolean(key && !current), error: current?.error ?? null, request, reload }
}
