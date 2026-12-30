import type { Job } from './jobs'

export type SortOrder = 'deadline' | 'priority'

export function sortJobs(jobs: Job[], order: SortOrder, todayKst: string): Job[] {
  const active = jobs.filter(job =>
    !['최종 합격', '불합격', '지원 철회'].includes(job.stage) &&
    (!job.deadline || job.deadline >= todayKst),
  )

  return active.sort((a, b) => {
    if (order === 'priority' && a.is_starred !== b.is_starred) {
      return a.is_starred ? -1 : 1
    }
    if (a.deadline !== b.deadline) {
      if (!a.deadline) return 1
      if (!b.deadline) return -1
      return a.deadline.localeCompare(b.deadline)
    }
    return a.id.localeCompare(b.id)
  })
}
