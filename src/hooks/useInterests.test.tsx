import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { listInterests, type Interest } from '../lib/interests'
import { useInterests } from './useInterests'

let owner = 'A'

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: owner } }),
}))

vi.mock('../lib/interests', () => ({ listInterests: vi.fn() }))

const interest: Interest = {
  id: 'one',
  user_id: 'A',
  role: '개발자',
  field: null,
  active: true,
  enabled_at: '2026-12-30T01:00:00Z',
}

test('discards the previous list and late results after an account switch', async () => {
  let finish!: (value: Interest[]) => void
  const delayed = new Promise<Interest[]>(resolve => { finish = resolve })
  vi.mocked(listInterests)
    .mockResolvedValueOnce([interest])
    .mockReturnValueOnce(delayed)
    .mockResolvedValueOnce([])

  const { result, rerender } = renderHook(useInterests)
  await waitFor(() => expect(result.current.data).toEqual([interest]))
  act(() => result.current.reload())
  owner = 'B'
  rerender()
  expect(result.current.data).toEqual([])
  await waitFor(() => expect(result.current.loading).toBe(false))
  await act(async () => finish([interest]))
  expect(result.current.data).toEqual([])
})
