import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { makeJob } from '../lib/jobFixture'
import { Skills } from './Skills'

const cloud = makeJob({ skills: ['aws', 'Git'] })
const other = makeJob({ role: '기획자', skills: ['Figma'] })
const source = {
  source: 'skillpath',
  backup_date: '2026-11-26',
  roles: [{
    role: cloud.role, code: 'cloud_engineer', total_postings: 230,
    skills: [{ skill: 'AWS', postings: 170 }, { skill: 'Linux', postings: 40 }],
  }],
}
let jobs = [other, cloud]
let owned: string[] | null = null
const save = vi.fn()
const mockFetch = vi.fn()
vi.mock('../hooks/useProfile', () => ({
  useProfile: () => ({ data: owned, loading: false, error: null, recoverable: [], save }),
}))
vi.mock('../hooks/useJobs', () => ({
  useJobs: () => ({ data: jobs, loading: false, error: null }),
}))

beforeEach(() => {
  jobs = [other, cloud]
  owned = null
  save.mockReset()
  mockFetch.mockReset().mockResolvedValue({ ok: true, json: async () => source })
  vi.stubGlobal('fetch', mockFetch)
})
afterEach(() => vi.unstubAllGlobals())

function show(path = '/skills') {
  render(<MemoryRouter initialEntries={[path]}><Skills /></MemoryRouter>)
}

function summary() {
  return within(screen.getByRole('region', { name: '선택 직무 요약' }))
    .getAllByRole('definition').map(value => value.textContent)
}

test('shows separate demand figures and opens the right filtered jobs list', async () => {
  show()
  await screen.findByText(/2026-11-26/)
  expect(summary()).toEqual(['1건', '2개', '—', '—'])
  const row = within(screen.getByRole('row', { name: /AWS/ }))
  expect(row.getByText('1/1')).toBeDefined()
  expect(row.getByText('170/230')).toBeDefined()
  const link = row.getByRole('link', { name: 'AWS' })
  const url = new URL(link.getAttribute('href')!, location.origin)
  expect(url.pathname).toBe('/jobs')
  expect(Object.fromEntries(url.searchParams)).toEqual({ role: cloud.role, skill: 'AWS' })
  expect(screen.queryByText('학습 후보')).toBeNull()
  fireEvent.change(screen.getByRole('combobox', { name: '직무' }), { target: { value: other.role } })
  expect(summary()).toEqual(['1건', '1개', '—', '—'])
  expect(screen.queryByRole('row', { name: /AWS/ })).toBeNull()
  expect(within(screen.getByRole('row', { name: /Figma/ })).getByText('자료 없음')).toBeDefined()
})

test('supports a role from the detail screen and labels synthetic counts', async () => {
  mockFetch.mockResolvedValue({ ok: true, json: async () => ({ ...source, source: 'sample', backup_date: null }) })
  show('/skills?' + new URLSearchParams({ role: other.role }))
  const select = await screen.findByRole<HTMLSelectElement>('combobox', { name: '직무' })
  expect(select.value).toBe(other.role)
  fireEvent.change(select, { target: { value: cloud.role } })
  await screen.findByText(/가상 자료/)
})

test('updates the SkillPath link when the selected role changes', async () => {
  jobs = [other, cloud, makeJob({ role: 'AI 엔지니어' })]
  show('/skills?' + new URLSearchParams({ role: 'AI 엔지니어' }))
  const select = screen.getByRole('combobox', { name: '직무' })
  const url = () => screen.getByRole('link', { name: 'SkillPath에서 학습 상담' }).getAttribute('href')
  expect(url()).toBe('https://skillpath.ilhyeon.com/?job=ai_engineer')
  fireEvent.change(select, { target: { value: cloud.role } })
  await screen.findByText(/2026-11-26/)
  expect(url()).toBe('https://skillpath.ilhyeon.com/?job=cloud_engineer')
  fireEvent.change(select, { target: { value: other.role } })
  expect(url()).toBe('https://skillpath.ilhyeon.com/')
})

test.each([
  { skills: [] as string[], expected: ['AWS', 'Git'] },
  { skills: ['aws'], expected: ['Git'] },
])('only marks unowned personal requirements as candidates for $skills', async ({ skills, expected }) => {
  owned = skills
  show()
  await screen.findByText(/2026-11-26/)
  const candidates = screen.getAllByText('학습 후보').map(label => label.closest('th')?.querySelector('a')?.textContent)
  expect(candidates).toEqual(expected)
})

test('counts matching skills once and excludes market-only skills from both personal metrics', async () => {
  owned = ['AWS', 'Linux']
  jobs = [cloud, makeJob({ skills: ['AWS', 'aws', 'Docker'] }), other]
  show()
  await screen.findByText(/2026-11-26/)
  expect(summary()).toEqual(['2건', '3개', '1개', '2개'])
  fireEvent.change(screen.getByRole('combobox', { name: '직무' }), { target: { value: other.role } })
  expect(summary()).toEqual(['1건', '1개', '0개', '1개'])
})

test('edits owned skills with market suggestions, retaining drafts across failed saves', async () => {
  save.mockRejectedValueOnce(new Error('offline'))
  show()
  const input = screen.getByLabelText('보유 기술')
  fireEvent.change(input, { target: { value: 'AWS, aws, Git' } })
  fireEvent.click(await screen.findByRole('button', { name: 'Linux' }))
  fireEvent.click(screen.getByRole('button', { name: '보유 기술 저장' }))
  await screen.findByRole('alert')
  expect(save).toHaveBeenCalledWith(['AWS', 'Git', 'Linux'])
  expect(screen.getByDisplayValue('AWS, Git, Linux')).toBeDefined()
  fireEvent.change(input, { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: '보유 기술 저장' }))
  await screen.findByText(/저장했어요/)
  expect(save).toHaveBeenLastCalledWith([])
})

test('keeps personal rows and editing available when market data is unreachable', async () => {
  mockFetch.mockRejectedValueOnce(new Error('offline'))
  show('/skills?' + new URLSearchParams({ role: cloud.role }))
  await screen.findByRole('alert')
  expect(screen.getByRole('link', { name: 'aws' })).toBeDefined()
  expect(screen.getByLabelText('보유 기술')).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
  await screen.findByText(/2026-11-26/)
})

test('offers registration and avoids a zero denominator when no jobs are saved', async () => {
  jobs = []
  show()
  await screen.findByText(/2026-11-26/)
  expect(screen.getByRole('link', { name: /공고 등록/ }).getAttribute('href')).toBe('/jobs/new')
  expect(screen.queryByText('0/0')).toBeNull()
  expect(screen.queryByText('학습 후보')).toBeNull()
})

test('links a code selection to the market and counts both spellings once per job', async () => {
  jobs = [other, { ...cloud, role: 'cloud_engineer' }, makeJob({ skills: ['Linux'] })]
  show('/skills?role=cloud_engineer')
  await screen.findByText(/2026-11-26/)
  expect(screen.getByRole<HTMLSelectElement>('combobox').value).toBe(cloud.role)
  expect(screen.getAllByRole('option')).toHaveLength(2)
  expect(summary()[0]).toBe('2건')
  const row = within(screen.getByRole('row', { name: /AWS/ }))
  expect(row.getByText('1/2')).toBeDefined()
  expect(row.getByText('170/230')).toBeDefined()
})

test('finds a coded role by label even without market data', async () => {
  jobs = [other, { ...cloud, role: 'ai_engineer' }]
  mockFetch.mockRejectedValueOnce(new Error('offline'))
  show('/skills?' + new URLSearchParams({ role: 'AI 엔지니어' }))
  await screen.findByRole('alert')
  expect(screen.getByRole<HTMLSelectElement>('combobox').value).toBe('AI 엔지니어')
  expect(screen.getByRole('link', { name: 'aws' })).toBeDefined()
})
