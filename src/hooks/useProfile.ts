import { createContext, useContext, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { fetchProfile, saveProfile } from '../providers'

type Profile = { owner: string; saveVersion?: number; data: string[] | null; error: string | null }

export function useProfileState() {
  const owner = useAuth().user?.id
  const [state, setState] = useState<Profile | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!owner) return
    let active = true
    fetchProfile(owner).then(
      data => { if (active) setState({ owner, data, error: null }) },
      () => {
        if (active) setState({ owner, data: null, error: '보유 기술을 불러오지 못했어요.' })
      },
    )
    return () => { active = false }
  }, [owner, revision])

  async function save(skills: string[] | null) {
    if (!owner) throw new Error('Login required')
    const data = await saveProfile(owner, skills)
    setState(previous => previous?.owner === owner ? {
      owner, data, error: null, saveVersion: (previous.saveVersion ?? 0) + 1,
    } : previous)
  }

  const current = state?.owner === owner ? state : null
  return {
    data: current?.data ?? null,
    saveVersion: current?.saveVersion ?? 0,
    loading: Boolean(owner && !current),
    error: current?.error ?? null,
    save,
    reload() {
      setState(null)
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
