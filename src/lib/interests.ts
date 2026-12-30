import { skillKey } from './demand'
import { roleLabel } from './roles'
import type { Job } from './jobs'

export type InterestInput = {
  role: string | null
  field: string | null
}

export type Interest = InterestInput & {
  id: string
  user_id: string
  active: boolean
  enabled_at: string
}

const linkedSkills = new Map([
  ['인프라 자동화', ['terraform', 'ansible']],
])

function normalizeRole(value: string) {
  return roleLabel(value).trim().toLowerCase()
}

export function matchesInterests(job: Pick<Job, 'role' | 'skills'>, interests: Interest[]): boolean {
  const role = normalizeRole(job.role)
  const skills = new Set(job.skills.map(skillKey))
  return interests.some(interest => {
    if (!interest.active || (interest.role && normalizeRole(interest.role) !== role)) return false
    if (!interest.field) return Boolean(interest.role)
    const field = skillKey(interest.field)
    return skills.has(field) || linkedSkills.get(field)?.some(skill => skills.has(skill))
  })
}

export { createInterest, deleteInterest, listInterests, updateInterest } from '../providers'
