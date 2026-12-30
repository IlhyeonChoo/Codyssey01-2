import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { getJob, listJobs, type Job } from '../lib/jobs'
import { todayKst } from '../lib/summary'

type Result<T> = {
  userId: string
  load: () => Promise<T>
  data: T
  error: string | null
}

function useJobQuery<T>(load: () => Promise<T>, empty: T) {
  const userId = useAuth().user?.id
  const [result, setResult] = useState<Result<T> | null>(null)
  const [revision, setRevision] = useState(0)

  function reload() {
    setResult(null)
    setRevision(count => count + 1)
  }

  useEffect(() => {
    if (!userId) {
      setResult(null)
      return
    }
    let active = true
    load().then(
      data => {
        if (active) setResult({ userId, load, data, error: null })
      },
      () => {
        const error = '공고를 불러오지 못했어요. 다시 시도해 주세요.'
        if (active) setResult({ userId, load, data: empty, error })
      },
    )
    return () => { active = false }
  }, [userId, load, empty, revision])

  // Hide a previous account or route's result even before the effect runs.
  const current = result?.userId === userId && result?.load === load ? result : null
  return {
    apply(change: (data: T) => T) {
      setResult(previous => {
        if (!previous || previous.userId !== userId || previous.load !== load) return previous
        return { ...previous, data: change(previous.data) }
      })
    },
    data: current ? current.data : empty,
    loading: Boolean(userId && !current),
    error: current?.error ?? null,
    reload,
  }
}

const emptyJobs: Job[] = []

export function useJobs() {
  const { apply, ...query } = useJobQuery(listJobs, emptyJobs)
  function replaceJob(saved: Job) {
    apply(jobs => jobs.map(job => job.id === saved.id ? saved : job))
  }
  return { ...query, replaceJob }
}

export function useJob(id: string) {
  const load = useCallback(() => getJob(id), [id])
  return useJobQuery(load, null)
}

export function useTodayKst() {
  const [today, setToday] = useState(() => todayKst())
  useEffect(() => {
    const midnight = Date.parse(`${today}T00:00:00+09:00`) + 86_400_000
    const timer = window.setTimeout(() => setToday(todayKst()), midnight - Date.now())
    return () => window.clearTimeout(timer)
  }, [today])
  return today
}
