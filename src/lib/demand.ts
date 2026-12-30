import { roleLabel } from './roles'
import type { Job } from './jobs'
import publicAliases from './skillAliases.json'

export type MarketRole = {
  code: string
  role: string
  total_postings: number
  skills: { skill: string; postings: number }[]
}

export type Demand = {
  source: 'sample' | 'skillpath'
  backup_date: string | null
  roles: MarketRole[]
}

// Only ship common spellings, independent of the private SkillPath checkout.
const aliases = new Map<string, string>()
for (const [name, variants] of Object.entries(publicAliases)) {
  for (const variant of [name, ...variants]) aliases.set(aliasKey(variant), name.toLowerCase())
}

function aliasKey(value: string) {
  return value.toLowerCase().replace(/[\s_·./()-]/g, '')
}

export function skillKey(skill: string) {
  return aliases.get(aliasKey(skill)) ?? skill.trim().toLowerCase()
}

export function uniqueSkills(skills: string[]) {
  const unique = new Map<string, string>()
  for (const skill of skills) {
    const key = skillKey(skill)
    if (key && !unique.has(key)) unique.set(key, skill.trim())
  }
  return [...unique.values()]
}

function validRole(row: MarketRole) {
  return row && typeof row.role === 'string' && row.role.trim() &&
    typeof row.code === 'string' && row.code.trim() &&
    Number.isSafeInteger(row.total_postings) && row.total_postings > 0 &&
    Array.isArray(row.skills) && row.skills.every(item =>
      item && typeof item.skill === 'string' && item.skill.trim() &&
      Number.isSafeInteger(item.postings) && item.postings >= 0 && item.postings <= row.total_postings,
    )
}

export function parseDemand(value: unknown): Demand {
  const data = value as Demand
  if (!data || !Array.isArray(data.roles) || !data.roles.every(validRole) ||
    !['sample', 'skillpath'].includes(data.source) ||
    (data.source === 'skillpath' && !/^\d{4}-\d{2}-\d{2}$/.test(data.backup_date ?? ''))) {
    throw new Error('Invalid demand data')
  }
  return data
}

export function compareDemand(jobs: Pick<Job, 'role' | 'skills'>[], role: string, market?: MarketRole) {
  const label = roleLabel(role)
  const selected = jobs.filter(job => roleLabel(job.role) === label)
  const rows = new Map<string, { skill: string; count: number; market: number | null }>()
  for (const { skill, postings } of market?.skills ?? []) {
    rows.set(skillKey(skill), { skill, count: 0, market: postings })
  }
  for (const job of selected) {
    for (const skill of uniqueSkills(job.skills)) {
      const key = skillKey(skill)
      const row = rows.get(key) ?? { skill, count: 0, market: null }
      row.count++
      rows.set(key, row)
    }
  }
  return {
    total: selected.length,
    rows: [...rows.values()].sort((a, b) =>
      b.count - a.count || (b.market ?? 0) - (a.market ?? 0) || a.skill.localeCompare(b.skill, 'ko'),
    ),
  }
}
