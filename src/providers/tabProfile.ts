import { skillKey, uniqueSkills } from '../lib/demand'

// Older builds stored profiles here. Only offer recovery for the current account.
const storageKey = 'jobtrack:tab-profile'

export function readTabSkills(owner: string): string[] {
  try {
    const value = sessionStorage.getItem(storageKey)
    if (!value) return []
    const profile = JSON.parse(value)
    if (profile?.owner !== owner || !Array.isArray(profile.skills) ||
        !profile.skills.every((skill: unknown) => typeof skill === 'string')) return []
    return uniqueSkills(profile.skills)
  } catch {
    return []
  }
}

export function missingSkills(skills: string[], saved: string[] | null) {
  const keys = new Set(saved?.map(skillKey))
  return skills.filter(skill => !keys.has(skillKey(skill)))
}

export function clearTabProfile() {
  try {
    sessionStorage.removeItem(storageKey)
  } catch {
    // Denied browser storage must not prevent sign-out.
  }
}
