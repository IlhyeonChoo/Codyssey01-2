import { expect, test } from 'vitest'
import { makeJob } from './jobFixture'
import { daysLeft, summarizeJobs, todayKst } from './summary'

test('uses Korea midnight across calendar years', () => {
  expect(todayKst(new Date('2026-12-31T14:59:59Z'))).toBe('2026-12-31')
  expect(todayKst(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01')
  expect(daysLeft('2027-01-01', '2026-12-31')).toBe(1)
  expect(daysLeft('2028-03-01', '2028-02-28')).toBe(2)
})

test('shows zero for all counts on an empty list', () => {
  const summary = summarizeJobs([], '2026-12-30')
  expect(Object.values(summary.stages)).toEqual([0, 0, 0, 0, 0, 0, 0])
  expect(summary.deadlines).toEqual({ today: 0, upcoming: 0, expired: 0 })
})

test('counts all stages and skips undated jobs only in deadline counts', () => {
  const jobs = [
    makeJob({ deadline: '2026-12-29' }),
    makeJob({ deadline: '2026-12-30' }),
    makeJob({ deadline: '2027-01-01' }),
    makeJob(),
  ]
  const summary = summarizeJobs(jobs, '2026-12-30')
  expect(summary.stages['관심']).toBe(4)
  expect(summary.deadlines).toEqual({ today: 1, upcoming: 1, expired: 1 })
  jobs[1].stage = '면접'
  const changed = summarizeJobs(jobs, '2026-12-30')
  expect(changed.stages['관심']).toBe(3)
  expect(changed.stages['면접']).toBe(1)
})
