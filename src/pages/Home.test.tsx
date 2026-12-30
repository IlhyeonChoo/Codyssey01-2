import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, test, vi } from 'vitest'
import { makeJob } from '../lib/jobFixture'
import { listJobs, updateJob } from '../lib/jobs'
import { todayKst } from '../lib/summary'
import { Home } from './Home'

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }))
vi.mock('../lib/jobs', { spy: true })

beforeEach(() => { vi.clearAllMocks() })

function showHome() {
  return render(<MemoryRouter><Home /></MemoryRouter>)
}

test('restores a saved star, reorders on priority and marks a deadline today', async () => {
  const first = makeJob({ title: '오늘 공고', deadline: todayKst() })
  const second = makeJob({ id: 'b', title: '다음 공고' })
  const saved = { ...second, is_starred: true }
  vi.mocked(listJobs).mockResolvedValueOnce([second, first]).mockResolvedValue([saved, first])
  vi.mocked(updateJob).mockResolvedValue(saved)
  const initial = showHome()
  expect(await screen.findByText('D-Day')).toBeDefined()
  expect(screen.getByLabelText(`${first.deadline} 마감 · D-Day`).getAttribute('datetime'))
    .toBe(first.deadline)
  expect(screen.getByRole('article', { name: '오늘 공고' })).toBeDefined()
  expect(screen.getAllByRole('article')[0].textContent).toContain('오늘 공고')
  fireEvent.click(screen.getByRole('button', { name: '다음 공고 중요 표시' }))
  await waitFor(() => expect(updateJob).toHaveBeenCalledWith('b', { is_starred: true }))
  initial.unmount()
  showHome()
  expect((await screen.findByRole('button', { name: '다음 공고 중요 표시' }))
    .getAttribute('aria-pressed')).toBe('true')
  fireEvent.change(screen.getByRole('combobox', { name: '정렬' }), { target: { value: 'priority' } })
  expect(screen.getAllByRole('article')[0].textContent).toContain('다음 공고')
})

test('removes completed cards only after successful stage changes', async () => {
  const job = makeJob()
  const accepted = makeJob({ stage: '최종 합격' })
  vi.mocked(listJobs).mockResolvedValueOnce([job]).mockResolvedValue([accepted])
  vi.mocked(updateJob).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(accepted)
  showHome()
  const select = await screen.findByRole('combobox', { name: '지원 단계' })
  fireEvent.change(select, { target: { value: '최종 합격' } })
  expect(await screen.findByRole('alert')).toBeDefined()
  expect(screen.getByText(job.title)).toBeDefined()
  fireEvent.change(select, { target: { value: '최종 합격' } })
  expect((await screen.findByRole('link', { name: '내 공고 보기' })).getAttribute('href')).toBe('/jobs')
  expect(screen.queryByText(job.title)).toBeNull()
})
