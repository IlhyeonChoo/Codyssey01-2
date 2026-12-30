import { expect, test } from 'vitest'
import { makeJob } from './jobFixture'
import { toPosting } from './posting'

test('maps the ten posting fields and preserves nulls without private job data', () => {
  const job = makeJob({ memo: 'private', text: 'Role description' })
  expect(toPosting(job)).toStrictEqual({
    id: 'manual-test',
    company: '테스트 회사',
    title: '클라우드 엔지니어 모집',
    industry: null,
    role: '클라우드 엔지니어',
    career: null,
    region: null,
    posted_at: null,
    text: 'Role description',
    url: null,
  })
})
