import { expect, test } from 'vitest'
import { compareDemand, parseDemand, uniqueSkills } from './demand'

const role = '클라우드 엔지니어'
const market = {
  code: 'cloud_engineer', role, total_postings: 230,
  skills: [{ skill: 'Kubernetes', postings: 165 }, { skill: 'Linux', postings: 75 }],
}
const jobs = [
  { role, skills: ['Kubernetes', ' kubernetes ', 'Kubernetes'] },
  { role, skills: ['KUBERNETES'] },
  { role, skills: ['Kubernetes', 'Git'] },
  { role, skills: ['Git'] },
  { role, skills: [] },
  { role: '다른 직무', skills: ['Kubernetes', 'Python'] },
]

test('counts tags once per posting and separates the two denominators', () => {
  const result = compareDemand(jobs, role, market)
  expect(result.total).toBe(5)
  expect(result.rows).toEqual([
    { skill: 'Kubernetes', count: 3, market: 165 },
    { skill: 'Git', count: 2, market: null },
    { skill: 'Linux', count: 0, market: 75 },
  ])
})

test('keeps market rows when no jobs have been saved', () => {
  expect(compareDemand([], role, market)).toEqual({
    total: 0,
    rows: [{ skill: 'Kubernetes', count: 0, market: 165 }, { skill: 'Linux', count: 0, market: 75 }],
  })
})

test('does not infer zero market demand for an unsupported role', () => {
  expect(compareDemand(jobs, '다른 직무')).toEqual({
    total: 1,
    rows: [{ skill: 'Kubernetes', count: 1, market: null }, { skill: 'Python', count: 1, market: null }],
  })
})

test('trims and deduplicates owned skills while preserving the original spelling', () => {
  expect(uniqueSkills([' AWS', 'aws', 'Linux ', '', '  ', 'C++', 'C#'])).toEqual(['AWS', 'Linux', 'C++', 'C#'])
})

test('rejects malformed or impossible historical counts', () => {
  const data = { source: 'skillpath', backup_date: '2026-11-26', roles: [market] }
  expect(parseDemand(data)).toEqual(data)
  expect(() => parseDemand({ ...data, backup_date: null })).toThrow()
  expect(() => parseDemand({ ...data, roles: [{ ...market, total_postings: 5 }] })).toThrow()
  expect(() => parseDemand({ ...data, source: 'unknown' })).toThrow()
})

test('counts aliases once without merging distinct or unknown skills', () => {
  const skills = ['k8s', 'Kubernetes', '쿠버네티스', 'Java', 'JavaScript', 'X-Y', 'XY']
  expect(uniqueSkills(skills)).toEqual(['k8s', 'Java', 'JavaScript', 'X-Y', 'XY'])
  const result = compareDemand([{ role, skills }], role, market)
  expect(result.rows[0]).toEqual({ skill: 'Kubernetes', count: 1, market: 165 })
})

test.each([['cloud_engineer', role], ['ai_engineer', 'AI 엔지니어']])(
  'combines %s and its label but keeps custom roles separate', (code, label) => {
    const saved = [{ role: code, skills: ['Linux'] }, { role: label, skills: [] }, { role: code + '2', skills: [] }]
    for (const selected of [code, label]) {
      expect(compareDemand(saved, selected)).toMatchObject({ total: 2, rows: [{ skill: 'Linux', count: 1 }] })
    }
  },
)

test('matches common Korean spellings without conflating Java and JavaScript', () => {
  expect(uniqueSkills(['Java', '자바', 'JavaScript', '자바스크립트', 'Terraform', '테라폼', 'Python', 'Python3']))
    .toEqual(['Java', 'JavaScript', 'Terraform', 'Python'])
})
