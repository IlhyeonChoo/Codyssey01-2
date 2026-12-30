import { afterEach, expect, test, vi } from 'vitest'
import { clearTabProfile, fetchProfile, saveProfile } from './tabProfile'

afterEach(() => {
  clearTabProfile()
  vi.unstubAllEnvs()
  vi.resetModules()
})

test('distinguishes an empty tab profile from no profile and clears it on account changes', async () => {
  expect(await fetchProfile('first')).toBeNull()
  await saveProfile('first', [])
  expect(await fetchProfile('first')).toEqual([])
  await saveProfile('first', ['AWS'])
  expect(await fetchProfile('first')).toEqual(['AWS'])
  expect(await fetchProfile('second')).toBeNull()
  expect(await fetchProfile('first')).toBeNull()
})

test('selects tab storage in browser mode and clears it when signing out', async () => {
  vi.stubEnv('VITE_SKILLPATH_MODE', 'browser')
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
  await provider.saveProfile('first', ['AWS'])
  expect(await provider.fetchProfile('first')).toEqual(['AWS'])
  signedOut()
  expect(await provider.fetchProfile('first')).toBeNull()
  unsubscribe()
  vi.doUnmock('./supabase/client')
})
