import { STAGES, type Job, type Stage } from './jobs'

const koreaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' })

export function todayKst(now = new Date()): string {
  return koreaDate.format(now)
}

export function daysLeft(deadline: string, today: string): number {
  return (Date.parse(deadline) - Date.parse(today)) / 86_400_000
}

export function summarizeJobs(jobs: Job[], todayKst: string) {
  const stages = Object.fromEntries(STAGES.map(stage => [stage, 0])) as Record<Stage, number>
  const deadlines = { today: 0, upcoming: 0, expired: 0 }

  for (const { stage, deadline } of jobs) {
    stages[stage]++
    if (!deadline) continue
    if (deadline === todayKst) deadlines.today++
    else if (deadline > todayKst) deadlines.upcoming++
    else deadlines.expired++
  }

  return { stages, deadlines }
}
