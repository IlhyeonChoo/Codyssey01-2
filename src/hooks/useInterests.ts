import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  createInterest,
  deleteInterest,
  type Interest,
  type InterestInput,
  listInterests,
  updateInterest,
} from '../lib/interests'

type Result = {
  owner: string
  data: Interest[]
  error: string | null
}

export function useInterests() {
  const owner = useAuth().user?.id
  const [result, setResult] = useState<Result | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    setResult(null)
    if (!owner) return
    let stale = false
    listInterests(owner).then(
      data => {
        if (!stale) setResult({ owner, data, error: null })
      },
      () => {
        if (!stale) setResult({ owner, data: [], error: '관심 조건을 불러오지 못했어요.' })
      },
    )
    return () => { stale = true }
  }, [owner, revision])

  function apply(change: (data: Interest[]) => Interest[]) {
    setResult(current => current && current.owner === owner
      ? { ...current, data: change(current.data) }
      : current)
  }

  async function add(input: InterestInput) {
    if (!owner) throw new Error('Login required')
    const created = await createInterest(owner, input)
    apply(data => [created, ...data])
  }

  async function update(id: string, changes: InterestInput | { active: boolean }) {
    if (!owner) throw new Error('Login required')
    const updated = await updateInterest(owner, id, changes)
    apply(data => data.map(row => row.id === id ? updated : row))
  }

  async function remove(id: string) {
    if (!owner) throw new Error('Login required')
    await deleteInterest(owner, id)
    apply(data => data.filter(row => row.id !== id))
  }

  const current = result?.owner === owner ? result : null
  return {
    data: current?.data ?? [],
    error: current?.error ?? null,
    loading: Boolean(owner && !current),
    reload: () => setRevision(value => value + 1),
    add,
    update,
    remove,
  }
}
