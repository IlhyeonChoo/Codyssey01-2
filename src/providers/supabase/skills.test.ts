import { afterEach, expect, test, vi } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('./client', () => ({ getSupabase: () => ({ rpc }) }))

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllEnvs()
  vi.resetModules()
})

test.each([
  ['live', null, 'live'],
  ['local', true, 'local'],
  ['local', false, 'sample'],
  ['sample', null, 'sample'],
  ['unknown', null, 'sample'],
] as const)('selects the disclosed mode for %s with permission %s', async (value, allowed, expected) => {
  vi.stubEnv('VITE_SKILLPATH_MODE', value)
  vi.stubEnv('VITE_SKILLPATH_OWNER_GPU', '')
  const { readAnalysis, requestAnalysis, resolveAnalysisMode } = await import('./skills')
  if (allowed !== null) rpc.mockResolvedValueOnce({ data: allowed })
  const mode = await resolveAnalysisMode()
  expect(mode).toBe(expected)
  expect(rpc.mock.calls).toEqual(value === 'local' ? [['can_use_local_analysis']] : [])
  rpc.mockResolvedValueOnce({ data: { mode: mode === 'sample' ? 'local' : 'sample' } })
    .mockResolvedValueOnce({ error: null })
    .mockResolvedValueOnce({ data: { mode, status: 'pending' } })
  expect(await readAnalysis('job', 'time', mode)).toBeNull()
  await requestAnalysis('job', 'time', mode)
  expect(rpc).toHaveBeenCalledWith('request_analysis', {
    p_job_id: 'job', p_updated_at: 'time', p_mode: expected,
  })
  expect(await readAnalysis('job', 'time', mode)).toEqual({ mode, status: 'pending' })
})

test('refuses to choose an analysis mode on an error or a malformed permission', async () => {
  vi.stubEnv('VITE_SKILLPATH_MODE', 'local')
  const { resolveAnalysisMode } = await import('./skills')
  rpc.mockResolvedValueOnce({ data: true, error: new Error('offline') })
    .mockResolvedValueOnce({ data: 'false' }).mockResolvedValueOnce({ data: null })
  await expect(resolveAnalysisMode()).rejects.toThrow()
  await expect(resolveAnalysisMode()).rejects.toThrow()
  await expect(resolveAnalysisMode()).rejects.toThrow()
  expect(rpc.mock.calls.every(([name]) => name === 'can_use_local_analysis')).toBe(true)
})

test.each([[true, 'local'], [false, 'sample']])('checks the owner permission on a sample deployment (%s)', async (allowed, mode) => {
  vi.stubEnv('VITE_SKILLPATH_MODE', 'sample')
  vi.stubEnv('VITE_SKILLPATH_OWNER_GPU', '1')
  rpc.mockResolvedValueOnce({ data: allowed })
  const { resolveAnalysisMode } = await import('./skills')
  expect(await resolveAnalysisMode()).toBe(mode)
  expect(rpc).toHaveBeenCalledWith('can_use_local_analysis')
})
