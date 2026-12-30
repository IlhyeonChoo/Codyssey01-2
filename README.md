# JobTrack

관심 있는 채용 공고를 모아 마감일, 지원 단계, 요구 기술과 개인 메모를 관리하는 한국어 React SPA입니다.
로그인한 계정마다 공고와 관심 조건을 따로 저장합니다.

- [GitHub 저장소](https://github.com/IlhyeonChoo/Codyssey01-2)
- [JobTrack 배포본](https://jobtrack.ilhyeon.com) · [회원가입 및 로그인](https://jobtrack.ilhyeon.com/login)
- 평가용 앱에서는 이메일 소유권을 확인하지 않습니다. 테스트 데이터만 입력해 주세요.
- React 19, TypeScript, Vite, React Router, CSS Modules, Supabase Auth 및 PostgreSQL을 사용합니다.
- 테스트 도구는 Vitest, jsdom, React Testing Library입니다.

## 평가용 시연 계정

[JobTrack 로그인 화면](https://jobtrack.ilhyeon.com/login)에서 아래 이메일과 비밀번호를 각각 복사해 붙여넣으세요.
별도 회원가입이나 Vercel 로그인은 필요하지 않습니다.

**이메일**

```text
jobtrack-demo-1696b930f4554e6f@example.org
```

**비밀번호**

```text
XP82dfQMySfvSkV
```

[내 공고](https://jobtrack.ilhyeon.com/jobs)에는 기업 채용 페이지에서 확인한 공고 20건과
SkillPath에 보관된 마감 공고 10건을 등록했습니다. 홈에서는 마감된 공고가 제외됩니다.

여러 사람이 함께 쓰는 계정입니다. 개인정보는 입력하지 말고, 수정과 삭제는 직접 추가한 테스트 공고로 진행해 주세요.

## 설치와 실행

Node.js 22.22.3과 npm 11에서 확인했습니다. 호환 범위는 [package.json](package.json)의 `engines`에 있습니다.

```bash
npm ci
cp -n .env.example .env.local
```

1. 전용 Supabase 테스트 프로젝트에서 [이메일 가입](https://supabase.com/docs/guides/auth/general-configuration)을 허용합니다. 익명 로그인은 끕니다.
2. SQL Editor에서 [001_personal.sql](supabase/migrations/001_personal.sql)을 **한 번만** 실행합니다.
   `jobs`와 `interests` 테이블, 유효성 검사, 소유자별 접근 정책(RLS)을 함께 만듭니다.
3. 테스트 프로젝트 SQL Editor에서 [ownership.sql](supabase/tests/ownership.sql)을 실행합니다.
   두 임시 사용자로 본인 행 접근과 타인 행 차단을 검사합니다. 테스트는 성공 시 전체 트랜잭션을 롤백합니다.
4. 프로젝트의 Connect와 [API Keys](https://supabase.com/docs/guides/api/api-keys)에서 확인한 값을 아래 이름으로 `.env.local`에 입력합니다.
5. Authentication → URL Configuration에서 로컬 Site URL을 `http://localhost:5173`으로 설정하고
   Redirect URLs에 `http://localhost:5173/**`를 추가합니다. 운영 중인 프로젝트라면 기존 Site URL을 유지하고 로컬 리디렉션만 허용합니다.

| 변수 | 값 |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_`로 시작하는 Publishable key |

`VITE_` 값은 브라우저에 포함됩니다. 비공개 키, service_role 키, DB 비밀번호를 넣지 마세요.
환경 변수를 변경하면 개발 서버를 다시 시작합니다.

```bash
npm run dev -- --port 5173 --strictPort
```

[로컬 앱](http://localhost:5173)에서 회원가입 후 로그인합니다. Confirm email이 켜져 있으면 메일 확인이 필요합니다.
[기본 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)는 팀 외 주소로 메일을 보내지 않습니다.
외부 가입을 받으려면 별도 SMTP를 구성하세요. 이메일 소유권을 검증하지 않아도 되는 격리된 실습 프로젝트에서는
Confirm email을 끄고 테스트 데이터만 사용하는 방법도 있습니다.

## 사용과 평가

[공고 등록 화면](https://jobtrack.ilhyeon.com/jobs/new)을 로그아웃 상태에서 열면 로그인 화면이 뜹니다.
시연 계정으로 로그인하면 원래 등록 화면으로 돌아옵니다. 아래 순서로 직접 만든 공고 한 건을 관리해 보세요.

| 경로 | 확인할 동작 |
| --- | --- |
| `/login` | 로그아웃 후 `/jobs/new` 직접 진입 → 로그인 → 원래 등록 화면 복귀 |
| `/jobs/new` | 필수 항목 공백과 잘못된 URL 검증 → 회사명·공고명·직무, 기술 Terraform, 마감일 입력 → D-Day 확인 → 저장 |
| `/jobs/:id` | 새로고침 후 값 확인 → 지원 단계 변경 → 기술 태그로 목록 필터링 |
| `/jobs/:id/edit` | 제목 수정 → 저장 → 같은 공고 상세에서 반영 확인 |
| `/` | 진행 중인 공고의 별표 변경과 정렬 확인. 마감된 공고와 종료 단계는 내 공고에서 확인 |
| `/jobs` | 단계별 건수와 마감 집계 확인 → 직무·기술 필터 조합 → 결과 없음 → 필터 초기화 |
| `/interests` | 분야에 인프라 자동화 등록 → Terraform 공고 확인 → 조건 수정·일시정지·재개·삭제 후 공고 유지 확인 |
| 그 외 | 미등록 주소에서 404 확인 후 내 공고로 이동 |

마지막으로 상세 화면에서 삭제를 취소해 보고, 다시 삭제를 확정한 후 목록을 새로고침합니다.
별도 브라우저에서 두 번째 계정으로 첫 계정의 상세 URL을 열어 미등록 ID와 동일하게 처리되는지 확인합니다.

## 코드에서 확인할 내용

- [라우팅](src/router.tsx)과 [공통 메뉴](src/components/Layout.tsx)가 화면 이동을 담당합니다.
  [AuthContext](src/auth/AuthContext.tsx)가 세션을 구독하고 [ProtectedRoute](src/auth/ProtectedRoute.tsx)가
  로그인 전 접근을 막습니다. 계정이 바뀌면 하위 화면을 새로 만듭니다.
- [useJobs와 useJob](src/hooks/useJobs.ts)은 요청 상태와 결과를 관리합니다.
  계정, 상세 ID, 재조회 요청이 바뀌면 이전 응답을 무시합니다. [API 모듈](src/lib/jobs.ts)이 원격 데이터를 읽고 씁니다.
- [공통 컴포넌트](src/components)는 로딩·실패·빈 결과(Loading, ErrorState, EmptyState),
  폼(Button, FormField, JobForm), 카드와 상태(JobCard, StageSelect, SkillTag, DeadlineBadge)로 나뉩니다.
- [등록](src/pages/JobCreate.tsx)은 응답 유실 시 같은 등록 키로 저장 결과를 먼저 확인합니다.
  DB의 사용자별 고유 제약으로 중복을 막고 입력이 달라졌다면 덮어쓰기 전에 확인합니다.
- [공고 폼](src/components/JobForm.tsx)의 마감일 입력은 D-Day를 바꿉니다.
  [공고 카드](src/components/JobCard.tsx)의 단계 변경은 저장 성공 후 집계를 바꾸고 기술 선택은 목록을 좁힙니다.
  [내 공고](src/pages/Jobs.tsx)의 `useMemo`는 공고 배열이나 한국 날짜가 바뀔 때 [집계](src/lib/summary.ts)를 다시 계산합니다.

## 검증과 배포

```bash
npm test -- --run
npm run build
```

2026-12-30에 Vercel 프로덕션 주소와 호스팅된 Supabase를 Chrome에서 검증했습니다.
로컬 자동 테스트 87건과 타입 검사, 프로덕션 빌드도 통과했습니다.

| 평가 항목 | 검증 결과 |
| --- | --- |
| 1. 기능 시연 | 배포본에서 회원가입, 원격 CRUD, 상세 새로고침, 404 확인. 다섯 화면에서 403 응답을 모의하고 재시도 후 실제 조회 성공 |
| 2. 구조와 재사용 | 여섯 보호 화면과 로그인·404, 공통 UI와 커스텀 훅, TypeScript 검사 확인 |
| 3. React 동작 | 마감일 미리보기, 단계 변경 후 건수 반영, 기술 필터, 오래된 응답 무시 테스트 통과 |
| 4. 기능 흐름 | 원격 Supabase Auth 계정 두 개로 공고와 관심 조건의 타인 접근 차단 확인. 저장 응답을 끊고 재시도해 공고 한 건 유지 확인 |
| 5. 보너스 | 세션 전역 관리, 보호 라우트, 필터 패널을 여닫을 때 집계 재사용 검증 |

Vercel에서 Vite 프로젝트로 설정하고 두 환경 변수를 배포 환경에도 등록한 뒤 빌드합니다.
[vercel.json](vercel.json)의 SPA 재작성 규칙이 상세 주소로 직접 들어온 요청을 앱에 전달합니다.
배포 후 [Supabase URL 설정](https://supabase.com/docs/guides/auth/redirect-urls)에 공개 주소와 허용할 복귀 경로를 등록합니다.
이메일 확인을 켜는 경우에는 허용한 주소로 확인 메일의 링크가 돌아오는지도 검증합니다.
