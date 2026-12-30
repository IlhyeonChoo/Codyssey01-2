import { expect, test } from 'vitest'
import { makeJob } from './jobFixture'
import { sortJobs } from './sortJobs'

const today = '2027-01-01'

test('sorts open jobs by the selected order with undated jobs last within each group', () => {
  const jobs = [
    makeJob({ id: 'undated' }),
    makeJob({ id: 'tomorrow', deadline: '2027-01-02', is_starred: true }),
    makeJob({ id: 'today', deadline: today }),
  ]
  expect(sortJobs(jobs, 'deadline', today).map(j => j.id)).toEqual(['today', 'tomorrow', 'undated'])
  expect(sortJobs(jobs, 'priority', today).map(j => j.id)).toEqual(['tomorrow', 'today', 'undated'])
  expect(jobs[0].id).toBe('undated')
})

test('excludes expired and terminal jobs, breaking ties by id', () => {
  const jobs = [
    makeJob({ id: 'b' }),
    makeJob({ id: 'a' }),
    makeJob({ deadline: '2026-12-31' }),
    makeJob({ stage: '최종 합격' }),
    makeJob({ stage: '불합격' }),
    makeJob({ stage: '지원 철회' }),
  ]
  expect(sortJobs(jobs, 'priority', today).map(j => j.id)).toEqual(['a', 'b'])
})
