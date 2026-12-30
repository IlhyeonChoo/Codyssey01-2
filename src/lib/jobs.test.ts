import { createClient, type Session } from '@supabase/supabase-js'
import { beforeEach, expect, test, vi } from 'vitest'
import { makeJob } from './jobFixture'
import { compareDemand } from './demand'
import { summarizeJobs } from './summary'
import { createJob, deleteJob, getJob, listJobs, updateJob } from './jobs'

const request = vi.fn<typeof fetch>()
const client = createClient('https://example.invalid', 'test', {
  global: { fetch: request },
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})

vi.mock('../providers/supabase/client', () => ({ getSupabase: () => client }))

const job = makeJob()
const session = vi.spyOn(client.auth, 'getSession')

beforeEach(() => {
  request.mockReset()
  session.mockResolvedValue({ data: { session: { user: { id: 'owner' } } as Session }, error: null })
})

test('rejects inserts without a session before making a request', async () => {
  session.mockResolvedValue({ data: { session: null }, error: null })
  await expect(createJob(job, 'posting', 'owner')).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
})

test('uses the current owner and supplied posting id even if an entire row is passed', async () => {
  request.mockResolvedValueOnce(Response.json(job))
  const prior = { ...job, user_id: 'other' }
  await createJob(prior, 'posting', 'owner')
  const body = JSON.parse(String(request.mock.calls[0][1]?.body))
  expect(body).toMatchObject({ user_id: 'owner', posting_id: 'posting', title: job.title })
  expect(body).not.toHaveProperty('id')
  expect(body).not.toHaveProperty('created_at')
})

test('recovers the saved row for a duplicate posting key', async () => {
  request.mockResolvedValueOnce(Response.json({ code: '23505' }, { status: 409 }))
    .mockResolvedValueOnce(Response.json([job]))
  expect(await createJob(job, 'manual-test', 'owner')).toEqual(job)
  expect(String(request.mock.calls[1][0])).toContain('posting_id=eq.manual-test')
})

test('does not request invalid job ids and does not distinguish out-of-scope rows', async () => {
  expect(await getJob('bad-id')).toBeNull()
  expect(request).not.toHaveBeenCalled()
  request.mockResolvedValueOnce(Response.json([]))
  expect(await getJob(job.id)).toBeNull()
})

test('updates only the requested job and requires deletion to affect a row', async () => {
  request.mockResolvedValueOnce(Response.json({ ...job, stage: '면접' }))
  expect((await updateJob(job.id, { stage: '면접' })).stage).toBe('면접')
  expect(String(request.mock.calls[0][0])).toContain('id=eq.' + job.id)
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({ stage: '면접' })
  request.mockResolvedValueOnce(Response.json({ code: 'PGRST116' }, { status: 406 }))
  await expect(deleteJob(job.id)).rejects.toBeDefined()
})

test('propagates errors instead of treating a failed list request as an empty result', async () => {
  request.mockResolvedValueOnce(Response.json({ message: 'unavailable' }, { status: 403 }))
  await expect(listJobs()).rejects.toBeDefined()
})

test('rejects anonymous sessions before writing personal data', async () => {
  session.mockResolvedValue({
    data: { session: { user: { id: 'anon', is_anonymous: true } } as Session },
    error: null,
  })
  request.mockResolvedValueOnce(Response.json(job))
  await expect(createJob(job, 'manual', 'owner')).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
})

test('does not insert a draft into a different account after a cross-tab login', async () => {
  request.mockResolvedValueOnce(Response.json(job))
  await expect(createJob(job, 'manual-draft', 'previous-owner')).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
})

test('reads capped pages across tied creation times for both summaries', async () => {
  const rows = ['c', 'b', 'a'].map(id => makeJob({ id, stage: '면접' }))
  request.mockResolvedValueOnce(Response.json(rows.slice(0, 2), { headers: { 'Content-Range': '0-1/3' } }))
    .mockResolvedValueOnce(Response.json(rows.slice(2), { headers: { 'Content-Range': '0-0/1' } }))
    .mockResolvedValueOnce(Response.json([]))
  const jobs = await listJobs()
  expect(jobs.map(item => item.id)).toEqual(['c', 'b', 'a'])
  expect(summarizeJobs(jobs, '2026-12-31').stages['면접']).toBe(3)
  expect(compareDemand(jobs, job.role).total).toBe(3)
  const pages = request.mock.calls.map(([url]) => new URL(String(url)).searchParams)
  expect(pages[0].get('order')).toBe('created_at.desc,id.desc')
  expect(pages[1].get('or')).toBe(`(created_at.lt.${job.created_at},and(created_at.eq.${job.created_at},id.lt.b))`)
  expect(pages.every(page => page.get('user_id') === 'eq.owner')).toBe(true)
})

test('rejects a partial list when the next page fails', async () => {
  request.mockResolvedValueOnce(Response.json([job], { headers: { 'Content-Range': '0-0/2' } }))
    .mockResolvedValueOnce(Response.json({ message: 'unavailable' }, { status: 403 }))
  await expect(listJobs()).rejects.toBeDefined()
})
