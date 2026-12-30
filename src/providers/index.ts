// The browser's backend boundary. Only provider modules depend on a specific SDK.
import { tabProfile } from '../lib/analysisMode'
import * as server from './supabase/skills'
import * as tab from './tabProfile'

export const { fetchProfile, saveProfile } = tabProfile ? tab : server
export { readAnalysis, requestAnalysis } from './supabase/skills'
export * from './supabase/session'
export * from './supabase/jobs'
export * from './supabase/interests'
