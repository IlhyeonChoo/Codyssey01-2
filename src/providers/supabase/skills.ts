import { analysisMode } from '../../lib/analysisMode'
import type { Analysis } from '../../lib/gap'
import { getSupabase } from './client'

export async function fetchProfile(owner: string): Promise<string[] | null> {
  const { data, error } = await getSupabase().from('profiles')
    .select('owned_skills').eq('user_id', owner).maybeSingle()
  if (error) throw error
  return data?.owned_skills ?? null
}

export async function saveProfile(owner: string, skills: string[] | null): Promise<string[] | null> {
  const { data, error } = await getSupabase().from('profiles')
    .upsert({ user_id: owner, owned_skills: skills }).select('owned_skills').single()
  if (error) throw error
  return data.owned_skills
}

export async function readAnalysis(id: string, version: string): Promise<Analysis | null> {
  const { data, error } = await getSupabase().rpc('read_analysis', { p_job_id: id, p_updated_at: version })
  if (error) throw error
  return data?.mode === analysisMode ? data : null
}

export async function requestAnalysis(id: string, version: string): Promise<void> {
  const { error } = await getSupabase().rpc('request_analysis', {
    p_job_id: id, p_updated_at: version, p_mode: analysisMode,
  })
  if (error) throw error
}
