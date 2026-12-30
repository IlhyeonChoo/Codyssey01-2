import { afterEach, expect, test, vi } from 'vitest'
import { clearTabProfile, readTabSkills } from './tabProfile'

afterEach(() => {
  vi.restoreAllMocks()
  clearTabProfile()
  vi.unstubAllEnvs()
  vi.resetModules()
})

test.each([undefined, 'browser', 'unknown', 'tags', 'sample', 'local', 'live'])(
  'keeps production profiles on the server in mode %s', async mode => {
    vi.stubEnv('PROD', true)
    vi.stubEnv('VITE_SKILLPATH_MODE', mode)
    const provider = await import('./index')
    const server = await import('./supabase/skills')
    const { workerEnabled } = await import('../lib/analysisMode')
    expect(provider.fetchProfile).toBe(server.fetchProfile)
    expect(provider.saveProfile).toBe(server.saveProfile)
    expect(workerEnabled).toBe(mode === 'sample' || mode === 'local' || mode === 'live')
  },
)

test('only offers valid legacy skills for the same account', () => {
  sessionStorage.setItem('jobtrack:tab-profile', JSON.stringify({ owner: 'first', skills: ['AWS', 'aws', ' '] }))
  expect(readTabSkills('second')).toEqual([])
  expect(readTabSkills('first')).toEqual(['AWS'])
  sessionStorage.setItem('jobtrack:tab-profile', JSON.stringify({ owner: 'first', skills: ['AWS', 1] }))
  expect(readTabSkills('first')).toEqual([])
  sessionStorage.setItem('jobtrack:tab-profile', 'incomplete')
  expect(readTabSkills('first')).toEqual([])
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
  expect(readTabSkills('first')).toEqual([])
})

test('clears legacy skills on sign-out', async () => {
  let signedOut!: () => void
  vi.doMock('./supabase/client', () => ({
    getSupabase: () => ({
      auth: {
        onAuthStateChange(callback: (event: string, session: null) => void) {
          signedOut = () => callback('SIGNED_OUT', null)
          return { data: { subscription: { unsubscribe: vi.fn() } } }
        },
      },
    }),
  }))
  const provider = await import('./index')
  const unsubscribe = provider.subscribeAccount(vi.fn())
  sessionStorage.setItem('jobtrack:tab-profile', JSON.stringify({ owner: 'first', skills: ['AWS'] }))
  signedOut()
  expect(readTabSkills('first')).toEqual([])
  unsubscribe()
  vi.doUnmock('./supabase/client')
})
