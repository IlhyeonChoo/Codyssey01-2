import type { Job } from './jobs'

export function makeJob(patch: Partial<Job> = {}): Job {
  return {
    id: 'a7ab4017-14bd-4f82-840a-8f145391ec44',
    user_id: 'owner',
    posting_id: 'manual-test',
    company: '테스트 회사',
    title: '클라우드 엔지니어 모집',
    industry: null,
    role: '클라우드 엔지니어',
    career: null,
    region: null,
    posted_at: null,
    text: '',
    url: null,
    deadline: null,
    skills: ['AWS'],
    is_starred: false,
    stage: '관심',
    memo: '',
    created_at: '2026-12-30T00:00:00Z',
    updated_at: '2026-12-30T00:00:00Z',
    ...patch,
  }
}
