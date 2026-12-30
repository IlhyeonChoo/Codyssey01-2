import { expect, test } from 'vitest'
import { compareSkills, type Analysis, type Skill } from './gap'

function skill(normalized: string, patch: Partial<Skill> = {}): Skill {
  return { normalized, type: 'required', confidence: 'high', evidence: normalized, ...patch }
}

const analysis: Analysis = {
  mode: 'sample',
  status: 'ready',
  skills: [skill('AWS'), skill('Linux'), skill('Kubernetes')],
  owned_skills: [' aws ', 'LINUX'],
  recommendation_status: 'empty',
  courses: [],
}

test('compares the same three requirements independently for each profile', () => {
  const first = compareSkills(analysis)!
  const second = compareSkills({ ...analysis, owned_skills: ['Kubernetes'] })!
  expect(first.required.map(skill => skill.owned)).toEqual([true, true, false])
  expect(second.required.map(skill => skill.owned)).toEqual([false, false, true])
  expect(first.preferred).toEqual([])
})

test('keeps only the strongest confirmed requirement and its own evidence per skill', () => {
  const result = compareSkills({
    ...analysis,
    skills: [
      skill('aws', { type: 'preferred' }),
      skill('AWS', { evidence: 'AWS 운영 경험' }),
      skill('AWS', { evidence: '추가 근거' }),
      skill('Linux', { confidence: 'uncertain' }),
      skill('Linux', { type: 'preferred' }),
      skill('Docker', { confidence: 'uncertain' }),
    ],
  })!
  expect(result.required).toMatchObject([{ normalized: 'AWS', evidence: 'AWS 운영 경험' }])
  expect(result.preferred).toMatchObject([{ normalized: 'Linux' }])
  expect(result.uncertain).toMatchObject([{ normalized: 'Docker' }])
})

test('distinguishes an unfilled profile from an explicitly empty list', () => {
  const unfilled = compareSkills({ ...analysis, owned_skills: null })!
  const empty = compareSkills({ ...analysis, owned_skills: [] })!
  expect(unfilled.required.map(skill => skill.owned)).toEqual([null, null, null])
  expect(empty.required.map(skill => skill.owned)).toEqual([false, false, false])
})

test.each(['failed', 'pending'] as const)('never reports gaps while extraction is %s', status => {
  expect(compareSkills({ ...analysis, status })).toBeNull()
})

test('an unsupported role only affects courses', () => {
  const result = compareSkills({ ...analysis, recommendation_status: 'unsupported' })
  expect(result?.required).toHaveLength(3)
})

test.each(['Kubernetes', ' k8s ', '쿠버네티스'])('recognizes owned %s across all requirements', alias => {
  const result = compareSkills({ ...analysis, owned_skills: ['AWS', 'Linux', alias] })!
  expect(result.required.map(row => row.owned)).toEqual([true, true, true])
})
