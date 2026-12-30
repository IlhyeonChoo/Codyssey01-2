import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, expect, test, vi } from 'vitest'
import { makeJob } from '../lib/jobFixture'
import { listJobs, updateJob } from '../lib/jobs'
import { listInterests } from '../lib/interests'
import { summarizeJobs } from '../lib/summary'
import { Jobs } from './Jobs'
import { Skills } from './Skills'

let currentUser = 'owner'
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: currentUser } }) }))
vi.mock('../lib/jobs', { spy: true })
vi.mock('../lib/interests', { spy: true })
vi.mock('../lib/summary', { spy: true })

const cloud = makeJob({ title: '클라우드 모집', skills: ['Terraform'] })
const web = makeJob({ id: 'b', title: '웹 개발 모집', role: '웹 개발', skills: ['React'] })

beforeEach(() => {
  currentUser = 'owner'
  vi.clearAllMocks()
  vi.mocked(listJobs).mockResolvedValue([cloud, web])
  vi.mocked(listInterests).mockResolvedValue([])
})

function showJobs(path = '/jobs') {
  render(<MemoryRouter initialEntries={[path]}><Jobs /></MemoryRouter>)
}

test('reuses the summary while toggling filters and recomputes on stage updates', async () => {
  const updated = makeJob({ ...cloud, stage: '면접' })
  vi.mocked(updateJob).mockResolvedValue(updated)
  vi.mocked(listJobs).mockResolvedValueOnce([cloud, web]).mockResolvedValue([updated, web])
  showJobs()
  await screen.findByText(cloud.title)
  const count = vi.mocked(summarizeJobs).mock.calls.length
  expect(count).toBeGreaterThan(0)
  const toggle = screen.getByRole('button', { name: '필터' })
  fireEvent.click(toggle)
  fireEvent.click(toggle)
  expect(summarizeJobs).toHaveBeenCalledTimes(count)
  fireEvent.change(screen.getAllByRole('combobox', { name: '지원 단계' })[0], {
    target: { value: '면접' },
  })
  await waitFor(() => expect(screen.getByRole('button', { name: '면접 1' })).toBeDefined())
  expect(vi.mocked(summarizeJobs).mock.calls.length).toBeGreaterThan(count)
  expect(updateJob).toHaveBeenCalledWith(cloud.id, { stage: '면접' })
  fireEvent.click(screen.getByRole('button', { name: '면접 1' }))
  expect(screen.queryByText(web.title)).toBeNull()
})

test('combines skill and role filters and offers reset for no matches', async () => {
  showJobs()
  fireEvent.click(await screen.findByRole('button', { name: 'Terraform' }))
  expect(screen.queryByText(web.title)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '필터' }))
  fireEvent.change(screen.getByRole('combobox', { name: '직무' }), { target: { value: web.role } })
  expect(screen.queryByText(cloud.title)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '필터 초기화' }))
  expect(screen.getAllByRole('article')).toHaveLength(2)
})

test('filters by active interests when opening from settings', async () => {
  vi.mocked(listInterests).mockResolvedValue([{
    id: 'a', user_id: 'owner', role: null, field: '인프라 자동화', active: true, enabled_at: '',
  }])
  showJobs('/jobs?interested=1')
  expect(await screen.findByText(cloud.title)).toBeDefined()
  expect(screen.queryByText(web.title)).toBeNull()
})

test('accepts skill links from other screens', async () => {
  showJobs('/jobs?skill=React')
  expect(await screen.findByText(web.title)).toBeDefined()
  expect(screen.queryByText(cloud.title)).toBeNull()
})

test('keeps a matching skill visible when expanding and collapsing a long tag list', async () => {
  const skills = ['AWS', 'Linux', 'SQL', 'Java', 'Git', 'Python', 'Go', 'Docker', 'Terraform']
  vi.mocked(listJobs).mockResolvedValue([{ ...cloud, skills }])
  showJobs('/jobs?skill=terraform')
  expect(await screen.findByRole('button', { name: 'Terraform' })).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: /1개 더 보기/ }))
  expect(screen.getByRole('button', { name: 'Docker' })).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: '기술 접기' }))
  expect(screen.queryByRole('button', { name: 'Docker' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Terraform' })).toBeDefined()
})

test('matches skill links from demand comparisons using the same tag normalization', async () => {
  vi.mocked(listJobs).mockResolvedValue([cloud, { ...web, skills: ['terraform'] }])
  showJobs('/jobs?' + new URLSearchParams({ skill: 'terraform', role: cloud.role }))
  expect(await screen.findByText(cloud.title)).toBeDefined()
  expect(screen.queryByText(web.title)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '필터' }))
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: '기술' }).value).toBe('Terraform')
})

test('hides both cards and their counts immediately when switching accounts', async () => {
  const { rerender } = render(<MemoryRouter><Jobs /></MemoryRouter>)
  expect(await screen.findByRole('button', { name: '전체 2' })).toBeDefined()
  vi.mocked(listJobs).mockResolvedValue([])
  currentUser = 'second'
  rerender(<MemoryRouter><Jobs /></MemoryRouter>)
  expect(screen.getByRole('status')).toBeDefined()
  expect(screen.queryByRole('article')).toBeNull()
  expect(screen.queryByRole('region', { name: '지원 현황' })).toBeNull()
  expect(await screen.findByRole('link', { name: /등록하기/ })).toBeDefined()
})

test('displays a failed interests lookup as a retryable error only when needed', async () => {
  vi.mocked(listInterests).mockRejectedValueOnce(new Error('offline'))
  showJobs('/jobs?interested=1')
  expect(await screen.findByRole('alert')).toBeDefined()
  expect(screen.queryByText(web.title)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '필터 초기화' }))
  expect(screen.getByText(web.title)).toBeDefined()
})

vi.mock('../hooks/useProfile', () => ({
  useProfile: () => ({ data: [], recoverable: [], loading: false }),
}))

test('opens only the matching coded posting from a demand link while offline', async () => {
  vi.mocked(listJobs).mockResolvedValue([{ ...cloud, role: 'cloud_engineer' }, { ...web, role: cloud.role }])
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  try {
    render(<MemoryRouter initialEntries={['/skills?' + new URLSearchParams({ role: cloud.role })]}>
      <Routes>
        <Route path="/skills" element={<Skills />} />
        <Route path="/jobs" element={<Jobs />} />
      </Routes>
    </MemoryRouter>)
    await screen.findByRole('alert')
    fireEvent.click(await screen.findByRole('link', { name: 'Terraform' }))
    await screen.findByText(cloud.title)
    expect(screen.getAllByRole('article')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '필터' }))
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: '직무' }).options).toHaveLength(2)
  } finally {
    vi.unstubAllGlobals()
  }
})

test('accepts a legacy role code and skill alias for a labelled posting', async () => {
  vi.mocked(listJobs).mockResolvedValue([{ ...cloud, role: 'AI 엔지니어', skills: ['Kubernetes'] }, web])
  showJobs('/jobs?role=ai_engineer&skill=k8s')
  await screen.findByText(cloud.title)
  expect(screen.queryByText(web.title)).toBeNull()
})
