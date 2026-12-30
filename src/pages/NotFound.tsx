import { PageState } from '../components/PageState'

export function NotFound() {
  return (
    <PageState
      title="페이지를 찾을 수 없어요"
      heading="404 Not Found"
      message="주소를 다시 확인하거나 내 공고 목록으로 이동해 주세요."
      to="/jobs"
      action="내 공고로 돌아가기"
    />
  )
}
