import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { getJob, listJobs, type Job } from '../lib/jobs'
import { makeJob } from '../lib/jobFixture'
import { useJob, useJobs, useTodayKst } from './useJobs'

let userId: string | null
vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: userId ? { id: userId } : null }),
}))
vi.mock('../lib/jobs', () => ({ listJobs: vi.fn(), getJob: vi.fn() }))

beforeEach(() => {
  userId = 'owner'
  vi.resetAllMocks()
})

test('distinguishes a list failure from an empty list after retry', async () => {
  vi.mocked(listJobs).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([])
  const { result } = renderHook(useJobs)
  expect(result.current.loading).toBe(true)
  await waitFor(() => expect(result.current.error).toBeTruthy())
  act(result.current.reload)
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.data).toEqual([])
  expect(result.current.error).toBeNull()
})

test('ignores an older job response after navigating to another job', async () => {
  let resolve!: (job: Job) => void
  vi.mocked(getJob).mockReturnValueOnce(new Promise<Job>(r => { resolve = r }))
    .mockResolvedValueOnce(makeJob({ id: 'B' }))
  const { result, rerender } = renderHook(useJob, { initialProps: 'A' })
  rerender('B')
  await waitFor(() => expect(result.current.data?.id).toBe('B'))
  await act(async () => resolve(makeJob({ id: 'A' })))
  expect(result.current.data?.id).toBe('B')
})

test('clears prior data on account change and discards late results', async () => {
  let resolve!: (jobs: Job[]) => void
  const mine = makeJob()
  const theirs = makeJob({ id: 'B', user_id: 'new' })
  vi.mocked(listJobs).mockResolvedValueOnce([mine])
    .mockReturnValueOnce(new Promise<Job[]>(r => { resolve = r }))
    .mockResolvedValueOnce([theirs])
  const { result, rerender } = renderHook(useJobs)
  await waitFor(() => expect(result.current.data).toEqual([mine]))
  act(result.current.reload)
  userId = 'new'
  rerender()
  expect(result.current.data).toEqual([])
  await waitFor(() => expect(result.current.data).toEqual([theirs]))
  await act(async () => resolve([mine]))
  expect(result.current.data).toEqual([theirs])
  userId = null
  rerender()
  expect(result.current.data).toEqual([])
  expect(listJobs).toHaveBeenCalledTimes(3)
})

test('updates the displayed date at midnight in Korea', () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2026-12-31T14:59:59Z'))
    const { result, unmount } = renderHook(useTodayKst)
    expect(result.current).toBe('2026-12-31')
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current).toBe('2027-01-01')
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})
