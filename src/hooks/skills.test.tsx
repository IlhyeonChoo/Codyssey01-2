import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { makeJob } from '../lib/jobFixture'
import { useAnalysis } from './useAnalysis'
import { ProfileContext, useProfile, useProfileState } from './useProfile'

const api = vi.hoisted(() => ({
  fetchProfile: vi.fn(), saveProfile: vi.fn(), readAnalysis: vi.fn(), requestAnalysis: vi.fn(),
  resolveAnalysisMode: vi.fn(),
}))
let owner = 'owner'
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: owner } }) }))
vi.mock('../providers', () => api)

beforeEach(() => {
  vi.resetAllMocks()
  owner = 'owner'
  api.resolveAnalysisMode.mockResolvedValue('sample')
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

test.each(['local', 'sample', 'live'])('submits the disclosed %s mode, job ID and version only', async mode => {
  const job = makeJob({ text: 'AWS', memo: 'private' })
  api.resolveAnalysisMode.mockResolvedValue(mode)
  api.readAnalysis.mockResolvedValueOnce(null).mockResolvedValue({ status: 'ready' })
  const { result } = renderHook(() => useAnalysis(job))
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.mode).toBe(mode)
  expect(api.readAnalysis).toHaveBeenCalledWith(job.id, job.updated_at, mode)
  expect(api.requestAnalysis).not.toHaveBeenCalled()
  await act(() => result.current.request())
  expect(api.requestAnalysis.mock.calls).toEqual([[job.id, job.updated_at, mode]])
  await waitFor(() => expect(result.current.data?.status).toBe('ready'))
})

test('hides previous permissions and ignores old actions across accounts', async () => {
  api.resolveAnalysisMode.mockResolvedValueOnce('local')
  api.readAnalysis.mockResolvedValue(null)
  const { result, rerender } = renderHook(() => useAnalysis(makeJob({ user_id: owner, text: 'AWS' })))
  await waitFor(() => expect(result.current.mode).toBe('local'))
  const oldRequest = result.current.request
  owner = 'other'
  rerender()
  expect(result.current.mode).toBeNull()
  await act(async () => { await oldRequest() })
  await waitFor(() => expect(result.current.mode).toBe('sample'))
  expect(api.requestAnalysis).not.toHaveBeenCalled()
  await act(() => result.current.request())
  expect(api.requestAnalysis).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'sample')
})

test('ignores a late permission response after switching accounts', async () => {
  let finish!: (mode: string) => void
  api.resolveAnalysisMode.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  api.readAnalysis.mockResolvedValue(null)
  const { result, rerender } = renderHook(() => useAnalysis(makeJob({ user_id: owner, text: 'AWS' })))
  owner = 'other'
  rerender()
  await waitFor(() => expect(result.current.mode).toBe('sample'))
  await act(async () => finish('local'))
  expect(result.current.mode).toBe('sample')
  expect(api.readAnalysis).toHaveBeenCalledTimes(1)
  expect(api.requestAnalysis).not.toHaveBeenCalled()
})

test('retries a failed permission check without submitting an analysis', async () => {
  api.resolveAnalysisMode.mockRejectedValueOnce(new Error('private'))
  api.readAnalysis.mockResolvedValue(null)
  const { result } = renderHook(() => useAnalysis(makeJob({ text: 'AWS' })))
  await waitFor(() => expect(result.current.error).toContain('불러오지 못했어요'))
  expect(result.current.mode).toBeNull()
  expect(api.readAnalysis).not.toHaveBeenCalled()
  await act(async () => { await result.current.request() })
  await act(async () => result.current.reload())
  await waitFor(() => expect(result.current.mode).toBe('sample'))
  expect(api.requestAnalysis).not.toHaveBeenCalled()
})

test('rejects late analysis reads across jobs and accounts', async () => {
  let finish!: (data: unknown) => void
  api.readAnalysis.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    .mockResolvedValue({ status: 'failed' })
  const { result, rerender } = renderHook((id: string) => useAnalysis(makeJob({ id, text: 'AWS' })), { initialProps: 'A' })
  await waitFor(() => expect(api.readAnalysis).toHaveBeenCalledOnce())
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

test('waits for a fresh profile after the same user signs back in', async () => {
  api.fetchProfile.mockResolvedValueOnce(['AWS']).mockResolvedValueOnce(['Linux'])
  const { result, rerender } = renderHook(useProfileState)
  await waitFor(() => expect(result.current.data).toEqual(['AWS']))
  owner = ''
  rerender()
  owner = 'owner'
  rerender()
  expect(result.current.loading).toBe(true)
  expect(result.current.data).toBeNull()
  await waitFor(() => expect(result.current.data).toEqual(['Linux']))
})

function ProfileWrapper({ children }: { children: React.ReactNode }) {
  return <ProfileContext.Provider value={useProfileState()}>{children}</ProfileContext.Provider>
}

test('refreshes a ready read after save and polls only the new recommendation', async () => {
  vi.useFakeTimers()
  try {
    let finish!: (skills: string[]) => void
    api.fetchProfile.mockResolvedValue([])
    api.saveProfile.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const ready = { status: 'ready', owned_skills: [], recommendation_status: 'ready' }
    api.readAnalysis.mockResolvedValueOnce(ready)
      .mockResolvedValueOnce({ ...ready, owned_skills: ['AWS'], recommendation_status: 'pending' })
      .mockResolvedValueOnce({ ...ready, owned_skills: ['AWS'], recommendation_status: 'empty' })
    const job = makeJob({ text: 'AWS' })
    const { result, rerender, unmount } = renderHook((detail: boolean) => ({
      profile: useProfile(), analysis: useAnalysis(detail ? job : { ...job, user_id: '' }),
    }), { wrapper: ProfileWrapper, initialProps: false })
    await act(async () => {})
    act(() => { void result.current.profile.save(['AWS']) })
    rerender(true)
    await act(async () => {})
    expect(result.current.analysis.data).toEqual(ready)
    await act(async () => finish(['AWS']))
    expect(result.current.analysis.data?.recommendation_status).toBe('pending')
    await act(async () => { await vi.advanceTimersByTimeAsync(60000) })
    expect(result.current.analysis.data?.recommendation_status).toBe('empty')
    expect(api.readAnalysis).toHaveBeenCalledTimes(3)
    expect(api.requestAnalysis).not.toHaveBeenCalled()
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

test('ignores a late pre-save read and keeps the current result on save failure', async () => {
  let finish!: (data: unknown) => void
  api.fetchProfile.mockResolvedValue([])
  api.saveProfile.mockResolvedValueOnce(['AWS']).mockRejectedValueOnce(new Error('offline'))
  api.readAnalysis.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    .mockResolvedValue({ status: 'ready', owned_skills: ['AWS'] })
  const { result } = renderHook(() => ({
    profile: useProfile(), analysis: useAnalysis(makeJob({ text: 'AWS' })),
  }), { wrapper: ProfileWrapper })
  await waitFor(() => expect(api.readAnalysis).toHaveBeenCalledOnce())
  await act(() => result.current.profile.save(['AWS']))
  await act(async () => finish({ status: 'ready', owned_skills: [] }))
  await act(async () => { await expect(result.current.profile.save([])).rejects.toThrow('offline') })
  expect(result.current.analysis.data?.owned_skills).toEqual(['AWS'])
  expect(api.readAnalysis).toHaveBeenCalledTimes(2)
  expect(api.requestAnalysis).not.toHaveBeenCalled()
})

test('discards an old account save and its pending timer on account change', async () => {
  vi.useFakeTimers()
  try {
    let finish!: (skills: string[]) => void
    api.fetchProfile.mockResolvedValueOnce([]).mockResolvedValueOnce(['Linux'])
    api.saveProfile.mockReturnValue(new Promise(resolve => { finish = resolve }))
    api.readAnalysis.mockResolvedValueOnce({ status: 'pending' })
      .mockResolvedValue({ status: 'ready', owned_skills: ['Linux'] })
    const { result, rerender } = renderHook(() => ({
      profile: useProfile(), analysis: useAnalysis(makeJob({ user_id: owner, text: 'AWS' })),
    }), { wrapper: ProfileWrapper })
    await act(async () => {})
    act(() => { void result.current.profile.save(['AWS']) })
    owner = 'other'
    rerender()
    expect(result.current.analysis.data).toBeNull()
    await act(async () => finish(['AWS']))
    await act(async () => { await vi.advanceTimersByTimeAsync(60000) })
    expect(result.current.profile.data).toEqual(['Linux'])
    expect(result.current.analysis.data?.owned_skills).toEqual(['Linux'])
    expect(api.readAnalysis).toHaveBeenCalledTimes(2)
  } finally {
    vi.useRealTimers()
  }
})
