import { afterEach, expect, test, vi } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('./client', () => ({ getSupabase: () => ({ rpc }) }))

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllEnvs()
  vi.resetModules()
})

test.each(['live', 'sample', 'unknown'])('requests only the disclosed mode for %s', async value => {
  vi.stubEnv('VITE_SKILLPATH_MODE', value)
  const { readAnalysis, requestAnalysis } = await import('./skills')
  const mode = value === 'live' ? 'live' : 'sample'
  rpc.mockResolvedValueOnce({ data: { mode: mode === 'sample' ? 'live' : 'sample' } })
    .mockResolvedValueOnce({ error: null })
    .mockResolvedValueOnce({ data: { mode, status: 'pending' } })
  expect(await readAnalysis('job', 'time')).toBeNull()
  await requestAnalysis('job', 'time')
  expect(rpc).toHaveBeenCalledWith('request_analysis', {
    p_job_id: 'job', p_updated_at: 'time', p_mode: mode,
  })
  expect(await readAnalysis('job', 'time')).toEqual({ mode, status: 'pending' })
})
