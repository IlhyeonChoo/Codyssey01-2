import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, expect, test, vi } from 'vitest'
import { AppRoutes } from '../router'
import { AuthProvider, useAuth } from './AuthContext'

const auth = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
}))
vi.mock('../providers/supabase/client', () => ({ getSupabase: () => ({ auth }) }))

vi.mock('../pages/Jobs', () => ({
  Jobs() {
    return <label>{useAuth().user?.id}<input aria-label="필터" /></label>
  },
}))

const unsubscribe = vi.fn()
let change: (event: string, session: { user: { id: string } } | null) => void

beforeEach(() => {
  vi.resetAllMocks()
  auth.onAuthStateChange.mockImplementation(callback => {
    change = callback
    return { data: { subscription: { unsubscribe } } }
  })
})

function Location() {
  const { pathname, search, hash } = useLocation()
  return <output>{pathname + search + hash}</output>
}

function start(path = '/jobs', state = {}) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, search: '?role=aws', hash: '#top', state }]}>
      <AuthProvider>
        <AppRoutes />
        <Location />
      </AuthProvider>
    </MemoryRouter>,
  )
}

function session(id: string | null) {
  act(() => change(id ? 'SIGNED_IN' : 'INITIAL_SESSION', id ? { user: { id } } : null))
}

test('hides private pages during restore and discards state on account switch', async () => {
  const view = start()
  expect(screen.queryByLabelText('필터')).toBeNull()
  expect(screen.queryByText('로그인')).toBeNull()
  session('alice')
  fireEvent.change(screen.getByLabelText('필터'), { target: { value: 'secret' } })
  session('bob')
  expect(screen.queryByText('alice')).toBeNull()
  expect(screen.queryByLabelText('필터')).toBeNull()
  expect(screen.queryByText('/jobs?role=aws#top')).toBeNull()
  await screen.findByRole('heading', { name: '홈' })
  fireEvent.click(screen.getByRole('link', { name: '내 공고' }))
  await screen.findByText('bob')
  expect(screen.getByLabelText<HTMLInputElement>('필터').value).toBe('')
  view.unmount()
  expect(unsubscribe).toHaveBeenCalledOnce()
})

test('returns to the requested internal URL after login and hides it on logout', async () => {
  start()
  session(null)
  await screen.findByRole('heading', { name: '로그인' })
  auth.signInWithPassword.mockImplementation(async () => {
    change('SIGNED_IN', { user: { id: 'alice' } })
    return { error: null }
  })
  enterCredentials()
  fireEvent.click(screen.getByRole('button', { name: '로그인' }))
  await screen.findByText('alice')
  expect(screen.getByText('/jobs?role=aws#top')).toBeDefined()
  auth.signOut.mockImplementation(async () => {
    change('SIGNED_OUT', null)
    return { error: null }
  })
  fireEvent.click(screen.getByRole('button', { name: '로그아웃' }))
  await screen.findByRole('heading', { name: '로그인' })
  expect(screen.queryByLabelText('필터')).toBeNull()
})

function enterCredentials() {
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'test@example.org' } })
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'sample-password' } })
}

test('displays confirmation instructions when signup returns no session', async () => {
  start('/login')
  session(null)
  auth.signUp.mockResolvedValue({ data: { session: null }, error: null })
  fireEvent.click(screen.getByRole('button', { name: '회원가입' }))
  enterCredentials()
  fireEvent.click(screen.getByRole('button', { name: '가입하기' }))
  expect(await screen.findByText(/확인 링크/)).toBeDefined()
  expect(screen.queryByLabelText('필터')).toBeNull()
})

test('shows a recoverable sign-in error without exposing raw errors', async () => {
  start('/login')
  session(null)
  auth.signInWithPassword.mockRejectedValue(new Error('internal error'))
  enterCredentials()
  fireEvent.click(screen.getByRole('button', { name: '로그인' }))
  const error = await screen.findByRole('alert')
  expect(error.textContent).not.toContain('internal error')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '로그인' }).disabled).toBe(false)
})

test('unknown routes remain public', () => {
  start('/invalid')
  expect(screen.getByText('404 Not Found')).toBeDefined()
})

vi.mock('../pages/Home', () => ({ Home: () => <h1>홈</h1> }))

test.each(['/', '/jobs', '/jobs/new', '/jobs/42', '/jobs/42/edit', '/interests', '/skills'])(
  'requires a session for %s',
  async path => {
    start(path)
    session(null)
    await screen.findByRole('heading', { name: '로그인' })
    expect(screen.getByText('/login')).toBeDefined()
  },
)

test.each(['https://example.org', '//example.org', '/login', '/\\example.org', '/bad/..//example.org'])(
  'ignores unsafe or recursive return URLs (%s)',
  async from => {
    start('/login', { from })
    session('alice')
    await screen.findByRole('heading', { name: '홈' })
  },
)

test('does not pass a private URL to the next session after signing out', async () => {
  start()
  session('alice')
  auth.signOut.mockImplementation(async () => {
    change('SIGNED_OUT', null)
    return { error: null }
  })
  fireEvent.click(screen.getByRole('button', { name: '로그아웃' }))
  await screen.findByRole('heading', { name: '로그인' })
  session('bob')
  await screen.findByRole('heading', { name: '홈' })
})

test('returns to a protected skills comparison after login', async () => {
  start('/login', { from: '/skills?role=cloud_engineer' })
  session('alice')
  expect(await screen.findByText('/skills?role=cloud_engineer')).toBeDefined()
})
