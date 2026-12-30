import type { AnalysisMode } from './analysisMode'
import { skillKey } from './demand'

export type Skill = {
  normalized: string
  type: 'required' | 'preferred'
  confidence: 'high' | 'uncertain'
  evidence: string
}

export type Course = {
  step: number
  skill: string
  title: string
  url: string
  reason: string
}

export type Analysis = {
  status: 'pending' | 'failed' | 'ready'
  mode: AnalysisMode | null
  skills: Skill[]
  recommendation_status: 'pending' | 'failed' | 'ready' | 'unsupported' | 'unconfigured' | 'empty' | null
  recommendations_stale?: boolean
  courses: Course[]
  owned_skills: string[] | null
  canonical_owned_skills?: string[] | null
}

export type ComparedSkill = Skill & { owned: boolean | null }

export function exceedsLocalLimit(text: string) {
  // SkillPath v3 wraps the body. Count Unicode code points as Python len() does.
  const maxBody = 25000 - '<posting>\n\n</posting>'.length
  if (text.length <= maxBody) return false
  return text.length > maxBody * 2 || Array.from(text).length > maxBody
}

function priority(skill: Skill) {
  if (skill.confidence !== 'high') return 0
  return skill.type === 'required' ? 2 : 1
}

export function compareSkills(analysis: Analysis) {
  if (analysis.status !== 'ready') return null

  const best = new Map<string, Skill>()
  for (const skill of analysis.skills) {
    const name = skillKey(skill.normalized)
    const previous = best.get(name)
    if (name && (!previous || priority(skill) > priority(previous))) best.set(name, skill)
  }

  // Older APIs omit the key. An explicit null means no current comparison yet.
  const names = analysis.canonical_owned_skills === undefined
    ? analysis.owned_skills : analysis.canonical_owned_skills
  const owned = names && new Set(names.map(skillKey))
  const required: ComparedSkill[] = []
  const preferred: ComparedSkill[] = []
  const uncertain: Skill[] = []
  for (const [name, skill] of best) {
    if (skill.confidence !== 'high') {
      uncertain.push(skill)
      continue
    }
    const group = skill.type === 'required' ? required : preferred
    group.push({ ...skill, owned: owned?.has(name) ?? null })
  }
  return { required, preferred, uncertain }
}
