import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { makeJob } from '../lib/jobFixture'
import { SkillComparison } from './SkillComparison'

vi.mock('../lib/analysisMode', () => ({ workerEnabled: false, analysisMode: 'sample' }))
vi.mock('../hooks/useProfile', () => ({ useProfile: () => ({ data: ['AWS'] }) }))
vi.mock('../hooks/useAnalysis', () => ({
  useAnalysis: () => { throw new Error('Tag comparisons must not invoke the worker') },
}))

test('compares deduplicated tags without inferring requirements or sending the body', () => {
  const job = makeJob({ skills: ['aws', 'AWS', 'Linux'], text: 'Kubernetes 필수' })
  render(<MemoryRouter><SkillComparison job={job} /></MemoryRouter>)
  expect(screen.getByRole('heading', { name: '보유 기술 1/2' })).toBeDefined()
  expect(screen.getAllByText('미보유')).toHaveLength(1)
  expect(screen.queryByText(/Kubernetes/)).toBeNull()
  expect(screen.queryByRole('button', { name: '분석 요청' })).toBeNull()
})
