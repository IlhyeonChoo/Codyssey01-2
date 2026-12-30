import type { Job, JobInput } from '../../lib/jobs'
import { getSupabase } from './client'

const editableKeys = [
  'company', 'title', 'industry', 'role', 'career', 'region', 'posted_at', 'text',
  'url', 'deadline', 'is_starred', 'skills', 'stage', 'memo',
] as const satisfies readonly (keyof JobInput)[]

function editableFields(input: Partial<JobInput>) {
  const keys = editableKeys.filter(key => input[key] !== undefined)
  return Object.fromEntries(keys.map(key => [key, input[key]]))
}

async function ownerId(expectedOwner?: string): Promise<string> {
  const { data, error } = await getSupabase().auth.getSession()
  if (error) throw error
  if (!data.session || data.session.user.is_anonymous) throw new Error('로그인이 필요합니다.')
  if (expectedOwner && data.session.user.id !== expectedOwner) {
    throw new Error('로그인 계정이 변경되었습니다.')
  }
  return data.session.user.id
}

export async function listJobs(): Promise<Job[]> {
  const { data, error } = await getSupabase().from('jobs')
    .select('*')
    .eq('user_id', await ownerId())
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

async function findJob(key: 'id' | 'posting_id', value: string, expectedOwner?: string): Promise<Job | null> {
  const { data, error } = await getSupabase().from('jobs')
    .select('*')
    .eq('user_id', await ownerId(expectedOwner))
    .eq(key, value)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function getJob(id: string): Promise<Job | null> {
  const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
  if (!uuid.test(id)) return null
  return findJob('id', id)
}

export async function getJobByPostingId(postingId: string, expectedOwner: string): Promise<Job | null> {
  return findJob('posting_id', postingId, expectedOwner)
}

export async function createJob(input: JobInput, postingId: string, expectedOwner: string): Promise<Job> {
  const row = { ...editableFields(input), user_id: await ownerId(expectedOwner), posting_id: postingId }
  const { data, error } = await getSupabase().from('jobs').insert(row).select().single()
  if (error?.code === '23505') {
    const saved = await getJobByPostingId(postingId, expectedOwner)
    if (saved) return saved
  }
  if (error) throw error
  return data
}

export async function updateJob(id: string, input: Partial<JobInput>): Promise<Job> {
  const { data, error } = await getSupabase().from('jobs')
    .update(editableFields(input))
    .eq('user_id', await ownerId())
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data
}

export async function deleteJob(id: string): Promise<void> {
  const { error } = await getSupabase().from('jobs')
    .delete()
    .eq('user_id', await ownerId())
    .eq('id', id)
    .select('id')
    .single()
  if (error) throw error
}
