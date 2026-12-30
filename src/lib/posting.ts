import type { Job } from './jobs'

export type Posting = Pick<Job,
  'id' | 'company' | 'title' | 'industry' | 'role' | 'career' |
  'region' | 'posted_at' | 'text' | 'url'
>

export function toPosting(job: Job): Posting {
  const { posting_id, company, title, industry, role, career, region, posted_at, text, url } = job
  return { id: posting_id, company, title, industry, role, career, region, posted_at, text, url }
}
