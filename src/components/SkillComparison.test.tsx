import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type { Analysis } from '../lib/gap'
import { makeJob } from '../lib/jobFixture'
import { SkillComparison } from './SkillComparison'

const { useAnalysis, request, reload } = vi.hoisted(() => ({
  useAnalysis: vi.fn(),
  request: vi.fn(),
  reload: vi.fn(),
}))

vi.mock('../hooks/useAnalysis', () => ({ useAnalysis }))
vi.mock('../lib/analysisMode', () => ({ workerEnabled: true, analysisMode: 'local' }))

afterEach(() => vi.resetAllMocks())

const course = {
  step: 1,
  title: 'EKS 입문',
  skill: 'Kubernetes',
  reason: '클러스터 운영을 실습해요.',
  url: 'https://skillbuilder.aws/learn/sample',
}
const analysis: Analysis = {
  status: 'ready',
  mode: 'sample',
  skills: ['AWS', 'Linux', 'Kubernetes'].map(normalized => ({
    normalized, type: 'required', confidence: 'high', evidence: normalized + ' 경험 필수',
  })),
  owned_skills: ['AWS', 'Linux'],
  recommendation_status: 'ready',
  courses: [course],
}

function show(data: Analysis | null, text = 'AWS 경험 필수', error: string | null = null, mode: Analysis['mode'] = data?.mode ?? 'sample') {
  useAnalysis.mockReturnValue({ data, mode, request, reload, loading: false, error })
  render(<MemoryRouter><SkillComparison job={makeJob({ text })} /></MemoryRouter>)
}

test('skips the hook and the opt-in when there is no text', () => {
  show(null, '   ')
  expect(useAnalysis).not.toHaveBeenCalled()
  expect(screen.queryByRole('button')).toBeNull()
})

test.each([
  ['클라우드 엔지니어', '?job=cloud_engineer'],
  ['cloud_engineer', '?job=cloud_engineer'],
  ['AI 엔지니어', '?job=ai_engineer'],
  ['ai_engineer', '?job=ai_engineer'],
  ['AI 엔지니어 인턴', ''],
  ['ai_engineer&next=https://example.org/', ''],
  ['//example.org/', ''],
])('links to SkillPath with only an allowlisted job code for %s', (role, query) => {
  const job = makeJob({ role, text: '공고 본문', memo: '개인 메모' })
  useAnalysis.mockReturnValue({ data: null, request, loading: false, error: null })
  render(<MemoryRouter><SkillComparison job={job} /></MemoryRouter>)
  const link = screen.getByRole('link', { name: 'SkillPath에서 학습 상담', description: /별도 로그인과 사용자 인증/ })
  expect(link.getAttribute('href')).toBe('https://skillpath.ilhyeon.com/' + query)
  expect(link.getAttribute('target')).toBe('_blank')
  expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  expect(link.getAttribute('referrerpolicy')).toBe('no-referrer')
  expect(request).not.toHaveBeenCalled()
})

test.each([
  ['sample', /SkillPath 모의 분석/],
  ['local', /공고 본문을 개인 GPU 서버로.*서버에 저장된 과정 목록/],
  ['live', /AWS Bedrock/],
] as const)('discloses %s processing before explicit opt-in', (mode, notice) => {
  show(null, 'AWS', null, mode)
  expect(request).not.toHaveBeenCalled()
  expect(screen.getByText(notice)).toBeDefined()
  if (mode !== 'local') expect(screen.queryByText(/개인 GPU 서버/)).toBeNull()
  expect(screen.getByText(/개인 메모는 전송하지 않아요/)).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: '분석 요청' }))
  expect(request).toHaveBeenCalledOnce()
})

test('offers no analysis action before the account mode is confirmed', () => {
  show(null, 'AWS', null, null)
  expect(screen.queryByRole('button', { name: '분석 요청' })).toBeNull()
  expect(screen.queryByText(/모의 분석|개인 GPU 서버|AWS Bedrock/)).toBeNull()
})

test('labels local results even when no skills are missing', () => {
  show({
    ...analysis, mode: 'local', owned_skills: ['AWS', 'Linux', 'Kubernetes'],
    recommendation_status: 'empty', courses: [],
  })
  expect(screen.getByText('개인 GPU 서버 · AI 분석')).toBeDefined()
  expect(screen.queryByText(/모의 분석|AWS Bedrock/)).toBeNull()
})

test('shows the sample label, original evidence, skill counts and course order', () => {
  show({
    ...analysis,
    skills: [...analysis.skills, {
      normalized: 'Docker', type: 'preferred', evidence: '도커', confidence: 'uncertain',
    }],
  })
  expect(screen.getByText(/모의 분석/)).toBeDefined()
  expect(screen.getByRole('region', { name: '공고별 역량 비교' }).id).toBe('compare')
  expect(screen.getByText('먼저 채울 기술')).toBeDefined()
  expect(screen.getByRole('heading', { name: '필수 2/3' })).toBeDefined()
  expect(screen.getByRole('heading', { name: '우대 요건 없음' })).toBeDefined()
  expect(screen.getByText('Kubernetes 경험 필수')).toBeDefined()
  expect(screen.getAllByText('미보유')).toHaveLength(1)
  expect(screen.getByText('Docker')).toBeDefined()
  expect(screen.getByText('보유 기술 관리').getAttribute('href')).toBe(
    '/skills?role=' + encodeURIComponent('클라우드 엔지니어'),
  )
  expect(screen.getByRole('link', { name: /EKS 입문/ }).getAttribute('href')).toBe(course.url)
  expect(screen.getByText(course.reason)).toBeDefined()
  expect(screen.getByText('1단계 · Kubernetes')).toBeDefined()
  expect(screen.getByText('교육과정 열기')).toBeDefined()
})

test('does not suggest a gap or show a sample badge when all requirements are met in live mode', () => {
  show({
    ...analysis, mode: 'live', owned_skills: ['AWS', 'Linux', 'Kubernetes'],
    recommendation_status: 'empty', courses: [],
  })
  expect(screen.getByRole('heading', { name: '필수 3/3' })).toBeDefined()
  expect(screen.queryByText(/모의 분석/)).toBeNull()
  expect(screen.queryByText('먼저 채울 기술')).toBeNull()
  expect(screen.queryByText('미보유')).toBeNull()
})

test('does not mark skills missing or show stale recommendations without a profile', () => {
  show({ ...analysis, owned_skills: null })
  expect(screen.getByText('보유 기술 입력 필요')).toBeDefined()
  expect(screen.queryByText('미보유')).toBeNull()
  expect(screen.queryByText(/EKS 입문/)).toBeNull()
})

test('distinguishes a failed read from an extraction request', () => {
  show(null, 'AWS', '결과 조회 실패')
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
  expect(reload).toHaveBeenCalledOnce()
  expect(request).not.toHaveBeenCalled()
})

test('offers a retry after failed extraction without showing previous gaps', () => {
  show({ ...analysis, status: 'failed' })
  expect(screen.getByText(/분석 실패/)).toBeDefined()
  expect(screen.queryByText('미보유')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
  expect(request).toHaveBeenCalledOnce()
})

test('shows a waiting state without stale information while the worker is pending', () => {
  show({ ...analysis, status: 'pending' })
  expect(screen.getByRole('status').textContent).toContain('분석 대기')
  expect(screen.queryByText('미보유')).toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
})

test.each([
  ['empty', /추천할 과정이 없어요/],
  ['unsupported', /지원하지 않는 직무/],
  ['pending', /과정을 찾는 중/],
  ['failed', /추천 실패/],
] as const)('keeps the comparison when recommendations are %s', (status, message) => {
  show({ ...analysis, recommendation_status: status })
  expect(screen.getByText('미보유')).toBeDefined()
  expect(screen.queryByText(/EKS 입문/)).toBeNull()
  expect(screen.getByText(message)).toBeDefined()
  if (status === 'failed') {
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(request).toHaveBeenCalledOnce()
  }
})

test('does not render unsafe or unrelated course links', () => {
  const courses = ['javascript:alert(1)', 'https://skillbuilder.aws.example.org/', 'blob:https://skillbuilder.aws/1']
    .map((url, i) => ({ ...course, url, step: i + 1 }))
  show({ ...analysis, courses })
  expect(screen.queryByRole('link', { name: /EKS 입문/ })).toBeNull()
})

const maxBody = '한'.repeat(25000 - '<posting>\n\n</posting>'.length - 1) + '🚀'

test('permits the complete 25000 character local message', () => {
  show(null, maxBody, null, 'local')
  expect(screen.getByRole('button', { name: '분석 요청' })).toBeDefined()
})

test.each(['new', 'failed'])('directs an oversized %s local analysis to editing without retry', state => {
  show(state === 'new' ? null : { ...analysis, status: 'failed', mode: 'local' }, maxBody + '한', null, 'local')
  expect(screen.getByRole('alert').textContent).toContain('본문을 줄여')
  expect(screen.queryByRole('button')).toBeNull()
  expect(screen.getByRole('link', { name: '공고 수정' }).getAttribute('href')).toBe(`/jobs/${makeJob().id}/edit`)
  expect(request).not.toHaveBeenCalled()
})

test('keeps the local message limit separate from sample analysis', () => {
  show(null, maxBody + '한', null, 'sample')
  expect(screen.getByRole('button', { name: '분석 요청' })).toBeDefined()
})

test('hides a cached Kubernetes course after an alias closes the gap', () => {
  show({ ...analysis, owned_skills: ['AWS', 'Linux', 'k8s'] })
  expect(screen.getByRole('heading', { name: '필수 3/3' })).toBeDefined()
  expect(screen.queryByRole('link', { name: /EKS 입문/ })).toBeNull()
  expect(screen.queryByText(course.reason)).toBeNull()
  expect(screen.getByText(/현재 추천할 과정이 없어요/)).toBeDefined()
})

test('keeps confirmed preferred gaps in order with their own reasons after filtering', () => {
  const preferred = { ...analysis.skills[0], type: 'preferred' as const }
  show({
    ...analysis, owned_skills: ['AWS', 'Linux', '쿠버네티스'],
    skills: [...analysis.skills, { ...preferred, normalized: 'Git' }, { ...preferred, normalized: 'Docker' },
      { ...preferred, normalized: 'Go', confidence: 'uncertain' }],
    courses: [course,
      { ...course, step: 2, skill: 'Git', title: 'Git 실습', reason: '버전 관리' },
      { ...course, step: 3, skill: 'Go', title: 'Go 실습' },
      { ...course, step: 4, skill: 'Docker', title: 'Docker 실습', reason: '컨테이너 관리' }],
  })
  expect(screen.getAllByRole('listitem').filter(item => item.querySelector('h4')).map(item => item.textContent))
    .toEqual(['1단계 · GitGit 실습버전 관리교육과정 열기', '2단계 · DockerDocker 실습컨테이너 관리교육과정 열기'])
})

test('offers an explicit refresh for a legacy recommendation without starting it on read', () => {
  show({ ...analysis, recommendations_stale: true, canonical_owned_skills: null })
  expect(screen.queryByText(course.title)).toBeNull()
  expect(screen.queryByText('먼저 채울 기술')).toBeNull()
  expect(request).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '추천 갱신' }))
  expect(request).toHaveBeenCalledOnce()
})

test('uses worker names for aliases outside the public list in both scores and courses', () => {
  show({
    ...analysis, owned_skills: ['AWS', 'Linux(Ubuntu)', 'Kubernetes'],
    canonical_owned_skills: ['AWS', 'Linux', 'Kubernetes'],
    courses: [{ ...course, skill: 'Linux', title: 'Linux 실습' }],
  })
  expect(screen.getByRole('heading', { name: '필수 3/3' })).toBeDefined()
  expect(screen.queryByText('미보유')).toBeNull()
  expect(screen.queryByText('Linux 실습')).toBeNull()
  expect(screen.getByText(/현재 추천할 과정이 없어요/)).toBeDefined()
})

test('does not show a previous profile score while new comparison names are pending', () => {
  show({ ...analysis, owned_skills: ['Linux(Ubuntu)'], canonical_owned_skills: null, recommendation_status: 'pending' })
  expect(screen.queryByText('먼저 채울 기술')).toBeNull()
  expect(screen.queryByText('보유 기술 입력 필요')).toBeNull()
  expect(screen.getByText(/과정을 찾는 중/)).toBeDefined()
})
