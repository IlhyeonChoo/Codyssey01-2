import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { makeJob } from '../lib/jobFixture'
import { JobCreate } from './JobCreate'
import { JobDetail } from './JobDetail'
import { JobEdit } from './JobEdit'

const api = vi.hoisted(() => ({
  getJob: vi.fn(),
  createJob: vi.fn(),
  getJobByPostingId: vi.fn(),
  updateJob: vi.fn(),
  deleteJob: vi.fn(),
}))

vi.mock('../lib/jobs', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/jobs')>(),
  ...api,
}))

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }))

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

function open(path = '/jobs/new') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/jobs" element={<h1>내 공고</h1>} />
        <Route path="/jobs/new" element={<JobCreate />} />
        <Route path="/jobs/:id" element={<JobDetail />} />
        <Route path="/jobs/:id/edit" element={<JobEdit />} />
      </Routes>
    </MemoryRouter>,
  )
}

function change(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: '저장' }))
}

test('rejects blanks and non-web links near their fields', () => {
  open()
  change(/회사명/, '  ')
  change(/공고명/, '\t ')
  change(/직무/, ' ')
  change(/원문 URL/, 'javascript:alert(1)')
  submit()
  for (const field of [/회사명/, /공고명/, /직무/, /원문 URL/]) {
    expect(screen.getByLabelText(field).getAttribute('aria-invalid')).toBe('true')
  }
  expect(screen.getByText(/https/)).toBeDefined()
  expect(document.activeElement).toBe(screen.getByLabelText(/회사명/))
  expect(screen.getByRole('textbox', { name: '회사명 *' })).toBe(document.activeElement)
})

test('previews the deadline in Korean time before submission', () => {
  vi.setSystemTime(new Date('2026-12-30T18:00:00Z'))
  open()
  change(/마감일/, '2027-01-01')
  expect(screen.getByText('D-1')).toBeDefined()
  change(/마감일/, '2026-12-31')
  expect(screen.getByText('D-Day')).toBeDefined()
})

function fillRequired() {
  change(/회사명/, ' 테스트 회사 ')
  change(/공고명/, ' 웹 개발자 ')
  change(/직무/, ' 개발 ')
}

test('guards against double submission and trims the required fields', async () => {
  api.createJob.mockReturnValue(new Promise(() => {}))
  open()
  fillRequired()
  const form = screen.getByRole('button', { name: '저장' }).closest('form')!
  fireEvent.submit(form)
  fireEvent.submit(form)
  expect(screen.getByRole('button', { name: '저장 중…' }).hasAttribute('disabled')).toBe(true)
  expect(api.createJob).toHaveBeenCalledTimes(1)
  expect(api.createJob).toHaveBeenCalledWith(
    expect.objectContaining({ company: '테스트 회사', title: '웹 개발자', role: '개발' }),
    expect.stringMatching(/^manual-[\da-f-]{36}$/),
    'owner',
  )
})

test('retries a failed insert with the same key only after confirming absence', async () => {
  api.createJob.mockRejectedValue(new Error('Offline'))
  api.getJobByPostingId.mockResolvedValue(null)
  open()
  fillRequired()
  submit()
  await screen.findByRole('alert')
  expect((screen.getByLabelText(/공고명/) as HTMLInputElement).value).toBe(' 웹 개발자 ')
  submit()
  await waitFor(() => expect(api.createJob).toHaveBeenCalledTimes(2))
  const key = api.createJob.mock.calls[0][1]
  expect(api.getJobByPostingId).toHaveBeenCalledWith(key, 'owner')
  const lookup = api.getJobByPostingId.mock.invocationCallOrder[0]
  expect(lookup).toBeLessThan(api.createJob.mock.invocationCallOrder[1])
  expect(api.createJob.mock.calls[1][1]).toBe(key)
})

function loseCreateResponse() {
  api.createJob.mockRejectedValue(new Error('Response lost'))
  api.getJobByPostingId.mockImplementation(() => {
    const [input, posting_id] = api.createJob.mock.calls[0]
    const saved = { ...input, id: '123', posting_id }
    api.getJob.mockResolvedValue(saved)
    return saved
  })
}

test('recovers a saved row after response loss without another insert', async () => {
  loseCreateResponse()
  open()
  fillRequired()
  submit()
  await screen.findByRole('alert')
  submit()
  expect(await screen.findByRole('heading', { name: '웹 개발자' })).toBeDefined()
  expect(api.createJob).toHaveBeenCalledTimes(1)
  expect(api.updateJob).not.toHaveBeenCalled()
})

test.each([true, false])('asks before replacing a recovered record (confirm %s)', async confirmed => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(confirmed)
  loseCreateResponse()
  api.updateJob.mockImplementation((id, input) => {
    api.getJob.mockResolvedValue({ id, ...input })
    return { id, ...input }
  })
  open()
  fillRequired()
  submit()
  await screen.findByRole('alert')
  change(/공고명/, '서버 개발자')
  submit()
  await screen.findByRole('heading', { name: confirmed ? '서버 개발자' : '웹 개발자' })
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('공고명'))
  expect(api.createJob).toHaveBeenCalledTimes(1)
  expect(api.updateJob).toHaveBeenCalledTimes(confirmed ? 1 : 0)
})

test.each(['/jobs/123', '/jobs/123/edit'])('shows a missing job for %s', async path => {
  api.getJob.mockResolvedValue(null)
  open(path)
  expect(await screen.findByText(/공고를 찾을 수 없어요/)).toBeDefined()
})

test('does not redirect when an old submit completes after leaving the form', async () => {
  let resolve!: (job: unknown) => void
  api.createJob.mockReturnValue(new Promise(done => { resolve = done }))
  open()
  fillRequired()
  submit()
  fireEvent.click(screen.getByRole('link', { name: /내 공고/ }))
  await screen.findByRole('heading', { name: '내 공고' })
  await act(async () => { resolve({ id: '123', ...api.createJob.mock.calls[0][0] }) })
  expect(screen.getByRole('heading', { name: '내 공고' })).toBeDefined()
})

test('validates changes, preserves hidden metadata and opens the updated detail', async () => {
  const job = makeJob({ industry: 'IT', region: '서울', career: '신입' })
  api.getJob.mockResolvedValue(job)
  api.updateJob.mockImplementation((id, input) => {
    const updated = { ...job, ...input, id }
    api.getJob.mockResolvedValue(updated)
    return updated
  })
  open(`/jobs/${job.id}/edit`)
  await screen.findByDisplayValue(job.title)
  change(/직무/, '  ')
  change(/원문 URL/, 'ftp://example.org')
  submit()
  expect(api.updateJob).not.toHaveBeenCalled()
  expect(screen.getByLabelText(/직무/).getAttribute('aria-invalid')).toBe('true')
  expect(screen.getByLabelText(/원문 URL/).getAttribute('aria-invalid')).toBe('true')
  change(/직무/, '개발')
  change(/공고명/, '수정된 공고')
  change(/원문 URL/, 'https://example.org')
  change(/기술/, ' AWS, Linux,,AWS ')
  submit()
  expect(await screen.findByRole('heading', { name: '수정된 공고' })).toBeDefined()
  const payload = api.updateJob.mock.calls[0][1]
  expect(payload).toEqual({ title: '수정된 공고', role: '개발', url: 'https://example.org', skills: ['AWS', 'Linux'] })
  expect(await api.getJob(job.id)).toMatchObject({ industry: 'IT', region: '서울' })
  for (const key of ['user_id', 'posting_id', 'id', 'created_at', 'updated_at']) {
    expect(payload).not.toHaveProperty(key)
  }
})

test('changes stage, cancels deletion and then deletes with confirmation', async () => {
  const job = makeJob()
  api.getJob.mockResolvedValue(job)
  api.updateJob.mockImplementation((id, patch) => {
    const updated = { ...job, id, ...patch }
    api.getJob.mockResolvedValue(updated)
    return updated
  })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  open(`/jobs/${job.id}`)
  await screen.findByRole('heading', { name: job.title })
  change(/지원 단계/, '면접')
  await screen.findByDisplayValue('면접')
  expect(api.updateJob).toHaveBeenCalledWith(job.id, { stage: '면접' })
  fireEvent.click(screen.getByRole('button', { name: '삭제' }))
  expect(api.deleteJob).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '삭제' }))
  expect(await screen.findByRole('heading', { name: '내 공고' })).toBeDefined()
  expect(confirm).toHaveBeenCalledTimes(2)
  expect(api.deleteJob).toHaveBeenCalledWith(job.id)
})

test('retries an unavailable detail without rendering unsafe links', async () => {
  const job = makeJob({ url: 'javascript:alert(1)' })
  api.getJob.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(job)
  open(`/jobs/${job.id}`)
  fireEvent.click(await screen.findByRole('button', { name: /다시/ }))
  expect(await screen.findByRole('heading', { name: job.title })).toBeDefined()
  expect(screen.queryByRole('link', { name: /원문/ })).toBeNull()
})

test('rejects an unencoded space in a posting URL before saving', () => {
  open()
  fillRequired()
  change(/원문 URL/, 'https://example.org/my job')
  submit()
  expect(screen.getByLabelText(/원문 URL/).getAttribute('aria-invalid')).toBe('true')
  expect(api.createJob).not.toHaveBeenCalled()
})

test('rolls the preview over at midnight while the form stays open', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-31T14:59:59Z'))
  open()
  change(/마감일/, '2027-01-01')
  expect(screen.getByText('D-1')).toBeDefined()
  act(() => vi.advanceTimersByTime(1000))
  expect(screen.getByText('D-Day')).toBeDefined()
})

test('keeps another tab’s stage when saving only the memo', async () => {
  const initial = makeJob({ skills: ['AWS', 'Linux'], role: 'cloud_engineer' })
  let latest = initial
  api.getJob.mockImplementation(async () => latest)
  api.updateJob.mockImplementation(async (_, patch) => {
    latest = { ...latest, ...patch }
    return latest
  })
  open(`/jobs/${initial.id}/edit`)
  await screen.findByDisplayValue(initial.title)
  latest = { ...initial, stage: '면접' }
  change(/개인 메모/, '면접 준비')
  submit()
  await screen.findByRole('heading', { name: initial.title })
  expect(latest).toMatchObject({ stage: '면접', memo: '면접 준비' })
  expect(api.updateJob).toHaveBeenCalledWith(initial.id, { memo: '면접 준비' })
})

test.each(['new', 'edit'])('saves a long posting intact on %s', async action => {
  const job = makeJob()
  const text = '한'.repeat(25001)
  api.getJob.mockResolvedValue(job)
  const save = action === 'new' ? api.createJob : api.updateJob
  save.mockReturnValue(new Promise(() => {}))
  open(action === 'new' ? '/jobs/new' : `/jobs/${job.id}/edit`)
  await screen.findByLabelText(/공고 본문/)
  if (action === 'new') fillRequired()
  change(/공고 본문/, text)
  submit()
  await waitFor(() => expect(save).toHaveBeenCalledOnce())
  expect(save.mock.calls[0][action === 'new' ? 0 : 1].text).toBe(text)
})

function loseEditResponse(losses = 1) {
  let saved = makeJob({ memo: 'A' })
  api.getJob.mockImplementation(async () => saved)
  api.updateJob.mockImplementation(async (_, patch) => {
    saved = { ...saved, ...patch }
    if (api.updateJob.mock.calls.length <= losses) throw new Error('Response lost')
    return saved
  })
  open(`/jobs/${saved.id}/edit`)
  return {
    read: () => saved,
    interview: () => { saved = { ...saved, stage: '면접' } },
  }
}

test('restores the original memo after a lost response without undoing another tab’s stage', async () => {
  const server = loseEditResponse()
  await screen.findByDisplayValue('A')
  change(/개인 메모/, 'B')
  submit()
  await screen.findByRole('alert')
  expect(server.read().memo).toBe('B')
  server.interview()
  change(/개인 메모/, 'A')
  change(/지역/, '서울')
  submit()
  await screen.findByRole('heading', { name: server.read().title })
  expect(server.read()).toMatchObject({ memo: 'A', stage: '면접', region: '서울' })
  expect(api.updateJob).toHaveBeenLastCalledWith(server.read().id, { memo: 'A', region: '서울' })
  expect(screen.getByText('A')).toBeDefined()
})

test('keeps the reverted draft on a failed retry lookup and retries the same field', async () => {
  const server = loseEditResponse()
  await screen.findByDisplayValue('A')
  change(/개인 메모/, 'B')
  submit()
  await screen.findByRole('alert')
  change(/개인 메모/, 'A')
  api.getJob.mockRejectedValueOnce(new Error('Offline'))
  submit()
  await screen.findByRole('alert')
  expect(screen.getByDisplayValue('A')).toBeDefined()
  expect(api.updateJob).toHaveBeenCalledOnce()
  submit()
  await screen.findByRole('heading', { name: server.read().title })
  expect(server.read().memo).toBe('A')
})

test('does not resend an edit already applied before a lost response', async () => {
  const server = loseEditResponse()
  await screen.findByDisplayValue('A')
  change(/개인 메모/, 'B')
  submit()
  await screen.findByRole('alert')
  submit()
  await screen.findByRole('heading', { name: server.read().title })
  expect(screen.getByText('B')).toBeDefined()
  expect(api.updateJob).toHaveBeenCalledOnce()
})

test('does not reclaim a confirmed field after a second unrelated response loss', async () => {
  const server = loseEditResponse(2)
  await screen.findByDisplayValue('A')
  change(/지원 단계/, '지원 완료')
  submit()
  await screen.findByRole('alert')
  expect(server.read().stage).toBe('지원 완료')
  change(/개인 메모/, 'B')
  submit()
  await screen.findByRole('alert')
  expect(api.updateJob).toHaveBeenLastCalledWith(server.read().id, { memo: 'B' })
  server.interview()
  submit()
  await screen.findByRole('heading', { name: server.read().title })
  expect(server.read()).toMatchObject({ memo: 'B', stage: '면접' })
})
