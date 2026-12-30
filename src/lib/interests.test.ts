import { expect, test } from 'vitest'
import { type Interest, matchesInterests } from './interests'

const cloud: Interest = {
  id: 'one',
  user_id: 'A',
  role: '클라우드 엔지니어',
  field: '인프라 자동화',
  active: true,
  enabled_at: '2026-12-30T01:00:00Z',
}

test.each(['인프라 자동화', 'Terraform', 'Ansible', ' ansible '])(
  'matches a field by tag or linked skill (%s)',
  skill => {
    const job = { role: '클라우드 엔지니어', skills: ['Linux', skill] }
    expect(matchesInterests(job, [cloud])).toBe(true)
  },
)

test('requires both role and field in a single condition', () => {
  const otherRole = { role: '백엔드', skills: ['Terraform'] }
  const otherField = { role: '클라우드 엔지니어', skills: ['Terraform Cloud'] }
  expect(matchesInterests(otherRole, [cloud])).toBe(false)
  expect(matchesInterests(otherField, [cloud])).toBe(false)
})

test('accepts any one active condition including a role-only or field-only one', () => {
  const job = { role: '백엔드', skills: ['Java'] }
  const byRole = { ...cloud, role: '백엔드', field: null }
  const byField = { ...cloud, role: null, field: 'java' }
  expect(matchesInterests(job, [cloud, byRole])).toBe(true)
  expect(matchesInterests(job, [byField, cloud])).toBe(true)
  expect(matchesInterests(job, [cloud, { ...byField, active: false }])).toBe(false)
  expect(matchesInterests(job, [])).toBe(false)
})

test.each([['cloud_engineer', cloud.role!], ['ai_engineer', 'AI 엔지니어']])(
  'matches %s in either direction with a field', (code, label) => {
    const job = { role: code, skills: ['Terraform'] }
    expect(matchesInterests(job, [{ ...cloud, role: label }])).toBe(true)
    expect(matchesInterests({ ...job, role: label }, [{ ...cloud, role: code }])).toBe(true)
    expect(matchesInterests(job, [{ ...cloud, role: label + '2' }])).toBe(false)
  },
)
