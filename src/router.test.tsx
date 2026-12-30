import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { AppRoutes } from './router'
import { makeJob } from './lib/jobFixture'

vi.mock('./auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'router-user' }, loading: false, error: null }),
}))
vi.mock('./hooks/useJobs', () => ({
  useJobs: () => ({ data: [], loading: false, error: null }),
  useTodayKst: () => "2026-12-30",
  useJob: (id: string) => ({ data: makeJob({ id }), loading: false, error: null }),
}))
vi.mock('./hooks/useInterests', () => ({
  useInterests: () => ({ data: [], loading: false, error: null }),
}))

function renderPath(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  )
}

test('renders the JobTrack header on startup', () => {
  renderPath('/')
  expect(screen.getByRole('banner').textContent).toContain('JobTrack')
})

test.each([
  ['/', '진행 중인 공고'],
  ['/jobs', '내 공고'],
  ['/jobs/new', '공고 등록'],
  ['/jobs/42', '공고 상세'],
  ['/jobs/42/edit', '공고 수정'],
  ['/interests', '관심 설정'],
  ['/unknown/path', '페이지를 찾을 수 없어요'],
])('opens %s directly', (path, name) => {
  renderPath(path)
  expect(screen.getByRole('heading', { level: 1, name })).toBeDefined()
  expect(document.title).toBe(`${name} · JobTrack`)
})

test('opens registration from the empty home screen', async () => {
  renderPath('/')
  fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: /등록/ }))
  expect(await screen.findByRole('heading', { name: '공고 등록' })).toBeDefined()
})

test('returns to the jobs list from an unknown address', async () => {
  renderPath('/jobs/42/missing')
  fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: /내 공고/ }))
  expect(await screen.findByRole('heading', { name: '내 공고' })).toBeDefined()
})

test('keeps the selected job when moving between detail and edit', async () => {
  renderPath('/jobs/123')
  fireEvent.click(screen.getByRole('link', { name: '공고 수정' }))
  const back = await screen.findByRole('link', { name: '상세로 돌아가기' })
  expect(back.getAttribute('href')).toBe('/jobs/123')
})

test('highlights the current section and closes the mobile menu after navigation', async () => {
  renderPath('/jobs/42')
  const toggle = screen.getByRole('button', { name: '메뉴' })
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  const menu = within(screen.getByRole('navigation'))
  expect(menu.getByRole('link', { current: 'page' }).textContent).toBe('내 공고')
  fireEvent.click(menu.getByRole('link', { name: '관심 설정' }))
  expect(await screen.findByRole('heading', { name: '관심 설정' })).toBeDefined()
  expect(screen.getByRole('button', { name: '메뉴' }).getAttribute('aria-expanded')).toBe('false')
})
