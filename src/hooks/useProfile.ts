import { createContext, useContext, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { fetchProfile, saveProfile } from '../providers'
import { clearTabProfile, missingSkills, readTabSkills } from '../providers/tabProfile'

type Profile = {
  owner: string
  data: string[] | null
  error: string | null
  recoverable: string[]
  saveVersion?: number
  submission?: { skills: string[]; status: 'pending' | 'failed' }
}

export function useProfileState() {
  const owner = useAuth().user?.id
  const [state, setState] = useState<Profile | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    setState(null)
    if (!owner) return
    let active = true
    fetchProfile(owner).then(
      data => {
        if (!active) return
        const recoverable = missingSkills(readTabSkills(owner), data)
        setState({ owner, data, error: null, recoverable })
      },
      () => {
        if (active) setState({ owner, data: null, recoverable: [], error: '보유 기술을 불러오지 못했어요.' })
      },
    )
    return () => { active = false }
  }, [owner, revision])

  const current = state?.owner === owner ? state : null
  async function save(skills: string[]) {
    if (!current || current.error || current.submission?.status === 'pending') throw new Error('Profile unavailable')
    const pending: Profile = { ...current, submission: { skills, status: 'pending' } }
    setState(pending)
    try {
      const data = await saveProfile(current.owner, skills)
      const recoverable = missingSkills(current.recoverable, data)
      const legacy = readTabSkills(current.owner)
      if (legacy.length && !missingSkills(legacy, data).length) clearTabProfile()
      setState(previous => previous === pending ? {
        owner: current.owner, data, recoverable, error: null, saveVersion: (current.saveVersion ?? 0) + 1,
      } : previous)
    } catch (error) {
      setState(previous => previous === pending ? { ...current, submission: { skills, status: 'failed' } } : previous)
      throw error
    }
  }

  return {
    data: current?.data ?? null,
    recoverable: current?.recoverable ?? [],
    submission: current?.submission,
    saveVersion: current?.saveVersion ?? 0,
    loading: Boolean(owner && !current),
    error: current?.error ?? null,
    save,
    reload() {
      setRevision(value => value + 1)
    },
  }
}

// The sidebar and the skills editor share one query per signed-in account.
export const ProfileContext = createContext<ReturnType<typeof useProfileState> | null>(null)

export function useProfile() {
  const profile = useContext(ProfileContext)
  if (!profile) throw new Error('ProfileContext is required')
  return profile
}
