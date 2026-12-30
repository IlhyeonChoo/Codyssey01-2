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
  courses: Course[]
  owned_skills: string[] | null
}

export type ComparedSkill = Skill & { owned: boolean | null }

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

  const owned = analysis.owned_skills && new Set(analysis.owned_skills.map(skillKey))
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
