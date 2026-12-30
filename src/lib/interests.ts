import type { Job } from './jobs'
import { getSupabase } from './supabase'

export type InterestInput = {
  role: string | null
  field: string | null
}

export type Interest = InterestInput & {
  id: string
  user_id: string
  active: boolean
  enabled_at: string
}

const linkedSkills = new Map([
  ['인프라 자동화', ['terraform', 'ansible']],
])

function normalize(value: string) {
  return value.trim().toLowerCase()
}

export function matchesInterests(job: Pick<Job, 'role' | 'skills'>, interests: Interest[]): boolean {
  const role = normalize(job.role)
  const skills = new Set(job.skills.map(normalize))
  return interests.some(interest => {
    if (!interest.active || (interest.role && normalize(interest.role) !== role)) return false
    if (!interest.field) return Boolean(interest.role)
    const field = normalize(interest.field)
    return skills.has(field) || linkedSkills.get(field)?.some(skill => skills.has(skill))
  })
}

export async function listInterests(userId: string): Promise<Interest[]> {
  const { data, error } = await getSupabase().from('interests')
    .select('*')
    .eq('user_id', userId)
    .order('enabled_at', { ascending: false })
  if (error) throw error
  return data
}

export async function createInterest(userId: string, input: InterestInput): Promise<Interest> {
  const { data, error } = await getSupabase().from('interests')
    .insert({ ...input, user_id: userId })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function updateInterest(
  userId: string,
  id: string,
  changes: InterestInput | { active: boolean },
): Promise<Interest> {
  const { data, error } = await getSupabase().from('interests')
    .update(changes)
    .eq('user_id', userId)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data
}

export async function deleteInterest(userId: string, id: string): Promise<void> {
  const { error } = await getSupabase().from('interests')
    .delete()
    .eq('user_id', userId)
    .eq('id', id)
    .select('id')
    .single()
  if (error) throw error
}
