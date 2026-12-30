import type { Interest, InterestInput } from '../../lib/interests'
import { getSupabase } from './client'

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
