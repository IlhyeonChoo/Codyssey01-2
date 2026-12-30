import { afterEach, expect, test, vi } from 'vitest'
import { getSupabase } from './supabase'

afterEach(() => vi.unstubAllEnvs())

test('reports missing configuration without creating a client', () => {
  vi.stubEnv('VITE_SUPABASE_URL', '')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '')
  expect(getSupabase).toThrow(/VITE_SUPABASE_URL/)
})

test('rejects non-public keys', () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'not-public')
  expect(getSupabase).toThrow(/publishable/i)
})

test('identifies just the missing setting when only the URL is available', () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '')
  expect(getSupabase).toThrow(/VITE_SUPABASE_PUBLISHABLE_KEY/)
  expect(getSupabase).not.toThrow(/VITE_SUPABASE_URL/)
})
