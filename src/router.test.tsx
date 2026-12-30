import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router'
import { expect, test, vi } from 'vitest'
import { AppRoutes } from './router'
import type { Analysis } from './lib/gap'
import { makeJob } from './lib/jobFixture'

vi.mock('./providers', () => ({ fetchProfile: vi.fn(async () => null), saveProfile: vi.fn(),
  resolveAnalysisMode: vi.fn(async () => 'sample'), readAnalysis: vi.fn(), requestAnalysis: vi.fn() }))

vi.mock('./auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'router-user' }, loading: false, error: null }),
}))
vi.mock('./hooks/useJobs', () => ({
  useJobs: () => ({ data: [], loading: false, error: null }),
  useTodayKst: () => "2026-12-30",
  useJob: (id: string) => ({ data: makeJob({ id, user_id: 'router-user', text: id === 'race' ? 'AWS' : '' }), loading: false, error: null }),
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
  ['/skills', '역량 비교'],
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

test('shows the same saved skills in navigation and the editor with a single read', async () => {
  const { fetchProfile, saveProfile } = await import('./providers')
  vi.mocked(fetchProfile).mockClear().mockResolvedValueOnce(['AWS', 'Linux'])
  vi.mocked(saveProfile).mockResolvedValueOnce(['Kubernetes'])
  renderPath('/skills')
  const banner = within(screen.getByRole('banner'))
  expect(await banner.findByText('AWS')).toBeDefined()
  expect(screen.getByDisplayValue('AWS, Linux')).toBeDefined()
  fireEvent.change(screen.getByLabelText('보유 기술'), { target: { value: 'Kubernetes' } })
  fireEvent.click(screen.getByRole('button', { name: '보유 기술 저장' }))
  expect(await banner.findByText('Kubernetes')).toBeDefined()
  expect(banner.queryByText('AWS')).toBeNull()
  expect(fetchProfile).toHaveBeenCalledTimes(1)
})

test('focuses the skill editor without resetting the selected role', async () => {
  renderPath('/skills?role=DevOps')
  const edit = await screen.findByRole('link', { name: '기술 편집' })
  expect(edit.getAttribute('href')).toBe('/skills?role=DevOps#owned')
  fireEvent.click(edit)
  expect(document.activeElement).toBe(screen.getByLabelText('보유 기술'))
})

test('returns focus to the mobile menu button when pressing Escape', () => {
  renderPath('/')
  const menu = screen.getByRole('button', { name: '메뉴' })
  fireEvent.click(menu)
  const link = screen.getByRole('link', { name: '역량 비교' })
  link.focus()
  fireEvent.keyDown(link, { key: 'Escape' })
  expect(menu.getAttribute('aria-expanded')).toBe('false')
  expect(document.activeElement).toBe(menu)
})

test('recovers only missing tab skills into the draft and waits for a successful save', async () => {
  const { fetchProfile, saveProfile } = await import('./providers')
  const key = 'jobtrack:tab-profile'
  const oldValue = JSON.stringify({ owner: 'router-user', skills: ['aws', 'Git', 'git'] })
  sessionStorage.setItem(key, oldValue)
  vi.mocked(fetchProfile).mockResolvedValueOnce(['AWS', 'Linux'])
  vi.mocked(saveProfile).mockClear().mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce(['AWS', 'Linux', 'Docker', 'Git'])
  renderPath('/skills')
  const input = await screen.findByDisplayValue('AWS, Linux')
  fireEvent.change(input, { target: { value: 'AWS, Linux, Docker' } })
  fireEvent.click(screen.getByRole('button', { name: '임시 기술 가져오기' }))
  expect(screen.getByDisplayValue('AWS, Linux, Docker, Git')).toBeDefined()
  expect(saveProfile).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '보유 기술 저장' }))
  await screen.findByText(/저장하지 못했어요/)
  expect(sessionStorage.getItem(key)).toBe(oldValue)
  expect(screen.getByDisplayValue('AWS, Linux, Docker, Git')).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: '보유 기술 저장' }))
  await screen.findByText(/보유 기술을 저장했어요/)
  expect(saveProfile).toHaveBeenLastCalledWith('router-user', ['AWS', 'Linux', 'Docker', 'Git'])
  expect(sessionStorage.getItem(key)).toBeNull()
  expect(screen.queryByRole('button', { name: '임시 기술 가져오기' })).toBeNull()
})

test.each(['success', 'failure'])('retains an in-flight save across navigation on %s', async outcome => {
  const { fetchProfile, saveProfile } = await import('./providers')
  let resolve!: (skills: string[]) => void
  let reject!: (error: Error) => void
  const request = new Promise<string[]>((accept, fail) => { resolve = accept; reject = fail })
  vi.mocked(fetchProfile).mockResolvedValueOnce(['AWS'])
  vi.mocked(saveProfile).mockClear().mockReturnValueOnce(request)
  renderPath('/skills')
  const input = await screen.findByDisplayValue('AWS')
  fireEvent.change(input, { target: { value: 'Linux' } })
  fireEvent.click(screen.getByRole('button', { name: '보유 기술 저장' }))
  const menu = within(screen.getByRole('navigation'))
  fireEvent.click(menu.getByRole('link', { name: '내 공고' }))
  await screen.findByRole('heading', { name: '내 공고' })
  fireEvent.click(within(screen.getByRole('navigation')).getByRole('link', { name: '역량 비교' }))
  const pending = await screen.findByRole<HTMLButtonElement>('button', { name: '저장 중…' })
  expect(pending.disabled).toBe(true)
  expect(screen.getByDisplayValue<HTMLTextAreaElement>('Linux').disabled).toBe(true)
  fireEvent.click(pending)
  expect(saveProfile).toHaveBeenCalledTimes(1)
  if (outcome === 'success') {
    resolve(['Linux'])
    await within(screen.getByRole('banner')).findByText('Linux')
  } else {
    reject(new Error('network'))
    await screen.findByText(/저장하지 못했어요/)
    expect(within(screen.getByRole('banner')).getByText('AWS')).toBeDefined()
  }
  expect(screen.getByDisplayValue<HTMLTextAreaElement>('Linux').disabled).toBe(false)
})

test('updates detail after navigating back during a profile save without re-extraction', async () => {
  const { fetchProfile, saveProfile, readAnalysis, requestAnalysis } = await import('./providers')
  let finish!: (skills: string[]) => void
  vi.mocked(fetchProfile).mockResolvedValueOnce([])
  vi.mocked(saveProfile).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const before: Analysis = {
    status: 'ready', mode: 'sample', owned_skills: [], courses: [], recommendation_status: 'ready',
    skills: [{ normalized: 'AWS', type: 'required', confidence: 'high', evidence: 'AWS' }],
  }
  vi.mocked(readAnalysis).mockResolvedValueOnce(before)
    .mockResolvedValueOnce({ ...before, owned_skills: ['AWS'], recommendation_status: 'empty' })
  function Back() {
    const navigate = useNavigate()
    return <button onClick={() => navigate(-1)}>Back</button>
  }
  render(<MemoryRouter initialEntries={['/jobs/race', '/skills']}><Back /><AppRoutes /></MemoryRouter>)
  fireEvent.change(await screen.findByLabelText('보유 기술'), { target: { value: 'AWS' } })
  fireEvent.click(screen.getByRole('button', { name: '보유 기술 저장' }))
  fireEvent.click(screen.getByText('Back'))
  await screen.findByRole('heading', { name: '필수 0/1' })
  finish(['AWS'])
  await within(screen.getByRole('region', { name: '내 보유 기술' })).findByText('AWS')
  await screen.findByRole('heading', { name: '필수 1/1' })
  expect(screen.getByText(/현재 추천할 과정이 없어요/)).toBeDefined()
  expect(requestAnalysis).not.toHaveBeenCalled()
})
