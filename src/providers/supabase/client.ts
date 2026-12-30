import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | undefined

export function getSupabase(): SupabaseClient {
  if (client) return client

  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  if (!url || !key) {
    const missing = [
      !url && 'VITE_SUPABASE_URL',
      !key && 'VITE_SUPABASE_PUBLISHABLE_KEY',
    ].filter(Boolean)
    throw new Error(`.env.local에서 ${missing.join(', ')} 값을 설정하고 앱을 다시 시작해 주세요.`)
  }
  if (!key.startsWith('sb_publishable_')) {
    throw new Error('Supabase의 공개 키(Publishable key)를 확인해 주세요.')
  }
  if (!URL.canParse(url) || !/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url)) {
    throw new Error('VITE_SUPABASE_URL에 Supabase 프로젝트 주소를 입력해 주세요.')
  }
  client = createClient(url, key)
  return client
}
