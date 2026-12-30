import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, test, vi } from 'vitest'
import { createInterest, deleteInterest, listInterests, updateInterest } from '../lib/interests'
import { Interests } from './Interests'

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'A' } }),
}))

vi.mock('../lib/interests', () => ({
  createInterest: vi.fn(),
  deleteInterest: vi.fn(),
  listInterests: vi.fn(),
  updateInterest: vi.fn(),
}))

const condition = {
  id: 'one',
  user_id: 'A',
  role: '개발자',
  field: null,
  active: true,
  enabled_at: '2026-12-30T01:00:00Z',
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(listInterests).mockResolvedValue([])
})

function openSettings() {
  render(<MemoryRouter><Interests /></MemoryRouter>)
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

test.each([
  [' 개발자 ', '', '개발자', null],
  ['', ' Java ', null, 'Java'],
  [' 개발자 ', ' Java ', '개발자', 'Java'],
] as const)('saves role "%s" and field "%s"', async (role, field, savedRole, savedField) => {
  vi.mocked(createInterest).mockResolvedValue({ ...condition, role: savedRole, field: savedField })
  openSettings()
  await screen.findByText('아직 저장한 관심 조건이 없어요.')
  fill('직종', role)
  fill('분야', field)
  click('조건 추가')
  const link = await screen.findByRole('link', { name: '조건에 맞는 내 공고 보기' })
  expect(link.getAttribute('href')).toBe('/jobs?interested=1')
  expect(createInterest).toHaveBeenCalledWith('A', { role: savedRole, field: savedField })
  expect(screen.getByRole('listitem').textContent).toContain(savedRole ?? savedField)
})

test('rejects whitespace in both fields before saving', async () => {
  openSettings()
  await screen.findByText('아직 저장한 관심 조건이 없어요.')
  fill('직종', '  ')
  fill('분야', '  ')
  click('조건 추가')
  expect(screen.getByRole('alert').textContent).toContain('직종이나 분야')
  expect(createInterest).not.toHaveBeenCalled()
})

test('edits, pauses, resumes and deletes just the selected condition', async () => {
  vi.mocked(listInterests).mockResolvedValue([condition])
  const updated = { ...condition, role: '디자이너' }
  vi.mocked(updateInterest)
    .mockResolvedValueOnce(updated)
    .mockResolvedValueOnce({ ...updated, active: false })
    .mockResolvedValueOnce(updated)
  openSettings()
  await screen.findByText('개발자')
  click('수정')
  fill('직종', '디자이너')
  click('변경 저장')
  await screen.findByText('디자이너')
  click('일시정지')
  await screen.findByRole('button', { name: '재개' })
  expect(screen.queryByRole('link', { name: '조건에 맞는 내 공고 보기' })).toBeNull()
  click('재개')
  await screen.findByRole('button', { name: '일시정지' })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  try {
    click('삭제')
    expect(deleteInterest).not.toHaveBeenCalled()
    click('삭제')
    await screen.findByText('아직 저장한 관심 조건이 없어요.')
    expect(deleteInterest).toHaveBeenCalledWith('A', 'one')
  } finally {
    confirm.mockRestore()
  }
})

test('retries a failed query and preserves the draft after a failed save', async () => {
  vi.mocked(listInterests).mockRejectedValueOnce(new Error('offline'))
  vi.mocked(createInterest).mockRejectedValueOnce(new Error('offline'))
  openSettings()
  fireEvent.click(await screen.findByRole('button', { name: /다시 시도/ }))
  await screen.findByText('아직 저장한 관심 조건이 없어요.')
  fill('직종', '개발자')
  click('조건 추가')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('저장'))
  expect(screen.getByDisplayValue('개발자')).toBeDefined()
})

test('shows a failed pause next to its condition without changing the active status', async () => {
  vi.mocked(listInterests).mockResolvedValue([condition])
  vi.mocked(updateInterest).mockRejectedValueOnce(new Error('offline'))
  openSettings()
  await screen.findByText('개발자')
  click('일시정지')
  const alert = await screen.findByRole('alert')
  expect(alert.closest('li')).toBe(screen.getByRole('listitem'))
  expect(screen.getByText('사용 중')).toBeDefined()
})
