export const STAGES = ['관심', '지원 완료', '서류 통과', '면접', '최종 합격', '불합격', '지원 철회'] as const
export type Stage = (typeof STAGES)[number]

export interface JobInput {
  company: string
  title: string
  industry: string | null
  role: string
  career: string | null
  region: string | null
  posted_at: string | null
  text: string
  url: string | null
  deadline: string | null
  is_starred: boolean
  skills: string[]
  stage: Stage
  memo: string
}

export interface Job extends JobInput {
  id: string
  user_id: string
  posting_id: string
  created_at: string
  updated_at: string
}

export { createJob, deleteJob, getJob, getJobByPostingId, listJobs, updateJob } from '../providers'
