import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { makeJob } from '../lib/jobFixture'
import { useAnalysis } from './useAnalysis'
import { useProfileState } from './useProfile'

const api = vi.hoisted(() => ({
  fetchProfile: vi.fn(), saveProfile: vi.fn(), readAnalysis: vi.fn(), requestAnalysis: vi.fn(),
}))
let owner = 'owner'
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: owner } }) }))
vi.mock('../providers', () => api)

beforeEach(() => {
  vi.resetAllMocks()
  owner = 'owner'
})

test('preserves an explicit empty profile and hides it when switching users', async () => {
  api.fetchProfile.mockResolvedValue(null)
  api.saveProfile.mockResolvedValue([])
  const { result, rerender } = renderHook(useProfileState)
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.data).toBeNull()
  await act(() => result.current.save([]))
  expect(api.saveProfile).toHaveBeenCalledWith('owner', [])
  expect(result.current.data).toEqual([])
  owner = 'other'
  rerender()
  expect(result.current.data).toBeNull()
  await waitFor(() => expect(result.current.loading).toBe(false))
})

test('submits only the selected job ID and version, then reads the result', async () => {
  const job = makeJob({ text: 'AWS', memo: 'private' })
  api.readAnalysis.mockResolvedValueOnce(null).mockResolvedValue({ status: 'ready' })
  const { result } = renderHook(() => useAnalysis(job))
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(api.requestAnalysis).not.toHaveBeenCalled()
  await act(() => result.current.request())
  expect(api.requestAnalysis.mock.calls).toEqual([[job.id, job.updated_at]])
  await waitFor(() => expect(result.current.data?.status).toBe('ready'))
})

test('rejects late analysis reads across jobs and accounts', async () => {
  let finish!: (data: unknown) => void
  api.readAnalysis.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    .mockResolvedValue({ status: 'failed' })
  const { result, rerender } = renderHook((id: string) => useAnalysis(makeJob({ id, text: 'AWS' })), { initialProps: 'A' })
  rerender('B')
  await waitFor(() => expect(result.current.data?.status).toBe('failed'))
  await act(async () => finish({ status: 'ready' }))
  expect(result.current.data?.status).toBe('failed')
  owner = 'other'
  rerender('B')
  expect(result.current.data).toBeNull()
})

test('polls pending recommendations until ready and stops on unmount', async () => {
  vi.useFakeTimers()
  try {
    const job = makeJob({ text: 'Kubernetes' })
    api.readAnalysis.mockResolvedValueOnce({ status: 'pending' })
      .mockResolvedValueOnce({ status: 'ready', recommendation_status: 'pending' })
      .mockResolvedValueOnce({ status: 'ready', recommendation_status: 'empty' })
    const { result, unmount } = renderHook(() => useAnalysis(job))
    await act(async () => { await vi.advanceTimersByTimeAsync(6000) })
    expect(result.current.data?.recommendation_status).toBe('empty')
    await act(async () => { await vi.advanceTimersByTimeAsync(60000) })
    expect(api.readAnalysis).toHaveBeenCalledTimes(3)
    api.readAnalysis.mockResolvedValue({ status: 'pending' })
    await act(async () => result.current.reload())
    unmount()
    await vi.advanceTimersByTimeAsync(60000)
    expect(api.readAnalysis).toHaveBeenCalledTimes(4)
  } finally {
    vi.useRealTimers()
  }
})

test('does not expose a server error or submit a new request on a failed read', async () => {
  api.readAnalysis.mockRejectedValue(new Error('private technical details'))
  const { result } = renderHook(() => useAnalysis(makeJob({ text: 'AWS' })))
  await waitFor(() => expect(result.current.error).toContain('불러오지 못했어요'))
  expect(result.current.error).not.toContain('private')
  expect(api.requestAnalysis).not.toHaveBeenCalled()
})
