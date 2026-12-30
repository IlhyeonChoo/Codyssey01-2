// One profile per tab. Switching accounts never reuses the previous user's skills.
const storageKey = 'jobtrack:tab-profile'

export async function fetchProfile(owner: string): Promise<string[] | null> {
  const value = sessionStorage.getItem(storageKey)
  if (!value) return null
  const profile = JSON.parse(value)
  if (profile?.owner !== owner || !Array.isArray(profile.skills) ||
      !profile.skills.every((skill: unknown) => typeof skill === 'string')) {
    sessionStorage.removeItem(storageKey)
    return null
  }
  return profile.skills
}

export async function saveProfile(owner: string, skills: string[] | null) {
  if (skills === null) sessionStorage.removeItem(storageKey)
  else sessionStorage.setItem(storageKey, JSON.stringify({ owner, skills }))
  return skills
}

export function clearTabProfile() {
  try {
    sessionStorage.removeItem(storageKey)
  } catch {
    // Denied browser storage must not prevent sign-out.
  }
}
