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

## Supabase를 선택한 이유와 Firebase 비교

두 사용자가 같은 채용 공고를 저장해도 각자의 메모와 지원 단계는 독립적이어야 합니다.
반대로 한 사용자가 응답을 받지 못해 같은 등록을 재시도하면 한 건만 남아야 합니다.
**Supabase Auth의 사용자 ID를 PostgreSQL의 접근 정책과 고유 제약에 함께 사용할 수 있어 Supabase를 선택했습니다.**

| 설계 기준 | Supabase Auth + PostgreSQL로 구현한 방식 | Firebase Authentication + Cloud Firestore로 설계할 경우 |
| --- | --- | --- |
| 사용자별 접근 | `jobs`와 `interests`의 `user_id`를 로그인한 사용자의 `auth.uid()`와 비교하는 [행 수준 보안(RLS)](https://supabase.com/docs/guides/database/postgres/row-level-security)을 적용합니다. | 사용자별 [하위 컬렉션](https://firebase.google.com/docs/firestore/data-model?hl=ko)을 만들고 [보안 규칙](https://firebase.google.com/docs/firestore/security/rules-conditions?hl=ko)에서 경로의 `uid`와 `request.auth.uid`를 비교합니다. |
| 같은 등록의 재시도 | [복합 고유 제약](https://www.postgresql.org/docs/current/ddl-constraints.html) `UNIQUE (user_id, posting_id)`로 한 사용자에게 같은 등록 키가 두 번 저장되는 것을 막습니다. | `users/{uid}/jobs/{postingId}`처럼 고정된 문서 경로를 재사용하고, 기존 문서가 있을 때 변경 내용을 덮어쓸지 결정합니다. |

Firebase는 공식 문서를 기준으로 설계를 비교했고, 실제 구현과 검증은 Supabase에서 진행했습니다.
Supabase에서는 테이블 구조를 바꿀 때 SQL 정책도 함께 점검해야 합니다. 대신 [마이그레이션](supabase/migrations/001_personal.sql) 하나로
두 규칙을 재현할 수 있습니다. [소유권 테스트](supabase/tests/ownership.sql)에서는 사용자 A의 두 번째 `manual-1` 등록이 거부되고,
사용자 B는 같은 키로 자기 공고를 저장할 수 있음을 확인했습니다.

### 연동하면서 해결한 문제

**1. 다른 사용자의 상세 주소를 알면 데이터를 읽거나 바꿀 수 있을까?**

로그인한 사용자도 다른 사람의 공고 ID로 직접 요청을 보낼 수 있습니다. 그래서 [화면 접근 제어](src/auth/ProtectedRoute.tsx)와 별도로
DB에서 `USING`으로 기존 행의 소유자를, `WITH CHECK`로 등록·수정 후 행의 소유자를 검사합니다.
호스팅된 Supabase에서 계정 B로 계정 A의 공고와 관심 조건을 조회·수정·삭제해 보니 각각 0건이 처리됐습니다.
타인 명의 등록과 소유권 이전은 오류 코드 `42501`로 거부됐습니다.

**2. DB에는 저장됐는데 브라우저가 성공 응답을 받지 못하면 어떻게 할까?**

배포본에서 등록 요청이 성공한 뒤 브라우저에서 HTTP 201 응답을 차단해 이 상황을 재현했습니다.
[JobCreate](src/pages/JobCreate.tsx)는 첫 제출 때 만든 `posting_id`를 같은 폼에서 유지합니다.
재시도하면 [getJobByPostingId](src/lib/jobs.ts)로 먼저 조회하고, 이미 저장된 값과 현재 입력이 다르면 수정 여부를 묻습니다.
연속 제출과 응답 유실 후 재시도를 거쳐 새로고침했을 때 **등록 요청 1회, 저장된 공고 1건**을 확인했습니다.
새 등록 화면에서 처음 저장할 때는 새 키가 발급되므로 회사명과 제목이 같은 공고를 별도로 등록할 수 있습니다.

## 설치와 실행

Node.js 22.22.3과 npm 11에서 확인했습니다. 호환 범위는 [package.json](package.json)의 `engines`에 있습니다.

```bash
npm ci
cp -n .env.example .env.local
```

1. 전용 Supabase 테스트 프로젝트에서 [이메일 가입](https://supabase.com/docs/guides/auth/general-configuration)을 허용합니다. 익명 로그인은 끕니다.
2. SQL Editor에서 [001 개인 공고](supabase/migrations/001_personal.sql) → [002 보유 기술](supabase/migrations/002_skills.sql) → [003 분석](supabase/migrations/003_analysis.sql) → [004 개인 GPU](supabase/migrations/004_local_analysis.sql) → [005 개인별 추천 갱신](supabase/migrations/005_recommendations.sql) 순으로 각 파일을 한 번씩 실행합니다. 이미 적용한 파일은 건너뜁니다.
3. 테스트 프로젝트에서 [기본 소유권](supabase/tests/ownership.sql)과 [보유 기술·분석 권한](supabase/tests/skills.sql)을 검사합니다.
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

## 역량 비교와 SkillPath 연동

1. **역량 비교**에서 직무를 고르고 보유 기술을 저장합니다. 빈칸으로 저장하면 0개로 기록합니다. 한 번도 입력하지 않은 경우에는 부족 기술을 판정하지 않습니다.
2. **기술별 수요**는 해당 직무의 내 공고 중 각 기술 태그가 붙은 비율을 보여줍니다. 같은 공고의 같은 기술은 한 번만 셉니다. 기술명을 누르면 해당 직무와 기술로 필터링한 공고가 열립니다.
3. **공고 상세**에서 분석 권한이 있는 본문에 한해 ‘분석 요청’을 선택합니다. 필수·우대 요건과 근거 문장을 확인하고, 내가 갖추지 않은 기술에 맞는 AWS Skill Builder 과정을 수강 순서대로 볼 수 있습니다. 불확실한 분류는 비교와 추천에서 제외합니다.
4. **SkillPath에서 학습 상담**을 누르면 별도 서비스가 열립니다. AI·클라우드 엔지니어는 직무 코드만 전달합니다. 계정과 보유 기술, 공고 본문, 메모는 공유하지 않습니다. SkillPath는 별도 승인을 받은 계정으로 로그인해야 합니다.

[기본 비교 자료](public/data/demand.json)는 합성 예시입니다. 실제 백업의 집계는 공개 범위가 확인될 때까지 배포에서 제외합니다.
직무별 비교는 저장한 태그를 사용하고, 공고별 분석은 본문을 사용합니다. 분석 요청이 없어도 공고를 등록하고 수정할 수 있습니다.

운영 [역량 비교 화면](https://jobtrack.ilhyeon.com/skills)은 계정별로 보유 기술을 저장합니다.
시연 계정과 일반 계정은 모의 분석을 사용합니다. [개인 GPU 분석](deploy/README.md#개인-gpu-분석)을 허용한 계정에서는 Ollama가 공고 본문에서 기술을 추출합니다. 분석 버튼 옆에서 처리 방식을 확인할 수 있습니다.
두 모드 모두 홈서버의 [Python 작업](worker/run.py)이 과정 목록을 조회합니다. 운영 환경에서는 AWS Bedrock을 호출하지 않습니다.
[분석 실행과 개인 서버 이전 가이드](deploy/README.md)에 테스트 환경, 실시간 분석 전환 조건, Nginx 설정과 PostgreSQL 데이터 이전 절차를 정리했습니다.

## 사용과 평가

### 화면 이동과 라우트

[공고 등록 화면](https://jobtrack.ilhyeon.com/jobs/new)을 로그아웃 상태에서 열면 로그인 화면이 뜹니다.
로그인하면 원래 등록 화면으로 돌아옵니다. 공고를 생성하면 상세가 열립니다.
내 공고 목록에서 이 공고를 다시 열어 수정한 뒤 상세 화면에서 삭제를 확정하면 목록으로 돌아옵니다.

[라우터](src/router.tsx)는 로그인과 404 화면을 공개하고 나머지 일곱 경로에 로그인을 요구합니다.

| 경로 | 화면 | 확인할 동작 |
| --- | --- | --- |
| `/login` | [로그인](src/pages/Login.tsx) | 회원가입, 로그인, 요청했던 화면으로 복귀 |
| `/` | [홈](src/pages/Home.tsx) | 진행 중인 공고의 중요 표시 변경, 마감 임박순·중요도순 정렬 |
| `/jobs` | [내 공고](src/pages/Jobs.tsx) | 단계별 건수와 마감 집계 확인, 직무·기술 필터 조합과 초기화 |
| `/jobs/new` | [공고 등록](src/pages/JobCreate.tsx) | 필수값·URL 검증, 기술에 Terraform 입력, 마감일 미리보기, 저장 후 상세 이동 |
| `/jobs/:id` | [공고 상세](src/pages/JobDetail.tsx) | 새로고침 후 값 확인, 지원 단계 변경, 기술별 목록 이동, 삭제 취소·확정 |
| `/jobs/:id/edit` | [공고 수정](src/pages/JobEdit.tsx) | 제목 수정 후 저장, 같은 공고 상세에서 변경 확인 |
| `/interests` | [관심 설정](src/pages/Interests.tsx) | 인프라 자동화 조건으로 Terraform 공고 확인, 조건 수정·일시정지·재개·삭제 후 공고 유지 확인 |
| `/skills` | [역량 비교](src/pages/Skills.tsx) | 보유 기술 저장, 직무별 수요와 학습 후보 비교, 기술별 공고 목록 이동 |
| `*` | [404 Not Found](src/pages/NotFound.tsx) | [미등록 주소](https://jobtrack.ilhyeon.com/unknown-page)에서 ‘내 공고로 돌아가기’ 선택 |

상세·수정 경로에서 ID가 잘못됐거나 공고가 삭제됐거나 다른 계정 소유이면 모두 ‘공고를 찾을 수 없어요.’를 표시합니다.
이렇게 하면 다른 사용자의 공고가 존재하는지 화면에서 구별할 수 없습니다.

### 배포본에서 확인한 공고 CRUD

2026-12-30에 Chrome으로 [JobTrack 배포본](https://jobtrack.ilhyeon.com)에 접속해 ‘잡트랙 랩스 (시연용)’ 공고 한 건을 등록했습니다.
아래 화면은 호스팅된 Supabase에 저장된 같은 공고를 조회·수정·삭제하는 과정입니다.

| 동작 | 확인 결과 | 배포 화면 |
| --- | --- | --- |
| 생성 · Create | 회사명·공고명·직무를 비우면 제출이 차단됐습니다. 세 항목을 입력하고 저장하자 전체 공고가 30건에서 31건으로 늘었습니다. | [필수값 오류](assets/screenshots/validation.png) · [등록 폼](assets/screenshots/create.png) |
| 조회 · Read | 새로고침 후에도 ‘클라우드 엔지니어’의 지원 단계가 ‘관심’으로 유지됐습니다. 목록에서 같은 공고를 다시 열었습니다. | [등록 직후 상세](assets/screenshots/detail.png) |
| 수정 · Update | 제목에 ‘(신입)’을 붙이고 지원 단계를 ‘면접’으로 바꿨습니다. 새로고침 후에도 변경한 제목·단계·메모와 중요 표시가 유지됐습니다. | [수정 폼](assets/screenshots/edit.png) · [저장 후 상세](assets/screenshots/updated.png) · [홈 중요도순](assets/screenshots/home.png) |
| 삭제 · Delete | 삭제를 취소하면 공고가 남았습니다. 삭제를 확정하고 목록을 새로고침한 뒤 기존 공고 30건의 ID가 등록 전과 모두 일치하는지 확인했습니다. | [삭제 전](assets/screenshots/jobs.png) · [삭제 후](assets/screenshots/deleted.png) |

**같은 기술 필터로 삭제 전후 비교**

삭제 전과 삭제 후에 같은 `Grafana` 필터를 적용했습니다. 상단 건수는 전체 공고를 기준으로 하고, 아래 카드는 필터에 맞는 공고만 보여 줍니다.

| 삭제 전 · 전체 31건, 면접 1건 | 삭제 후 · 전체 30건, 면접 0건 |
| :---: | :---: |
| ![Grafana 필터로 시연 공고 한 건이 표시된 내 공고 목록](assets/screenshots/jobs.png) | ![같은 필터에서 삭제 후 일치하는 공고가 없는 목록](assets/screenshots/deleted.png) |

<details>
<summary>등록과 수정 과정의 화면 6장 펼치기</summary>

| 필수 항목 오류와 마감일 미리보기 | 홈에서 중요도순으로 정렬한 결과 |
| :---: | :---: |
| ![회사명, 공고명, 직무의 필수값 오류와 D-9 미리보기](assets/screenshots/validation.png) | ![중요도순으로 정렬한 홈의 첫 번째 카드](assets/screenshots/home.png) |
| **등록 폼** | **수정 폼** |
| ![클라우드 엔지니어 공고 등록 직전](assets/screenshots/create.png) | ![제목, 지원 단계, 중요 표시와 메모 수정](assets/screenshots/edit.png) |
| **등록 후 상세** | **수정 후 상세** |
| ![지원 단계가 관심인 최초 공고 상세](assets/screenshots/detail.png) | ![제목과 메모가 바뀌고 중요 표시와 면접 단계가 저장된 공고 상세](assets/screenshots/updated.png) |

</details>

## 코드 구조와 React 동작

- [pages](src/pages)는 경로별로 조회 결과에 맞는 화면을 구성하고 등록·수정 등 작업별 함수를 연결합니다.
- [components](src/components)는 여러 화면에서 공통으로 사용하는 폼, 카드, 상태 안내를 렌더링합니다.
- [hooks](src/hooks)는 계정별 조회, 로딩·오류 상태, 재시도와 결과 갱신을 관리합니다.
- [providers](src/providers/index.ts)는 로그인·공고·관심 설정·보유 기술·분석 요청을 연결합니다. Supabase SDK 호출은 [전용 모듈](src/providers/supabase)에 모았습니다.

### 공통 상태 UI와 재사용 컴포넌트

표시 방식이나 입력 동작이 같으면 하나의 컴포넌트로 분리하고, 화면별 값과 이벤트 처리 함수는 props로 받습니다.
아래 10개는 각각 두 개 이상의 소스 파일에서 사용합니다.

| 역할 | 재사용 컴포넌트 | 개수 |
| --- | --- | ---: |
| 조회 상태 안내 | `Loading`, `ErrorState`, `EmptyState` | 3 |
| 폼 입력과 제출 | `Button`, `FormField`, `JobForm` | 3 |
| 공고 표시와 조작 | `JobCard`, `StageSelect`, `SkillTag`, `DeadlineBadge` | 4 |
| **합계** | | **10** |

홈·내 공고·상세·수정·관심 설정에서 같은 조회 상태를 처리합니다.
배포 검증에서는 다섯 화면의 응답을 브라우저에서 지연시키고 403 오류를 모의한 뒤, 재시도해 실제 원격 데이터가 표시되는지 확인했습니다.

| 상태 | 컴포넌트와 화면 예시 |
| --- | --- |
| 로딩 | [Loading](src/components/Loading.tsx)이 상세에서는 공고, 관심 설정에서는 관심 조건을 불러오는 중이라고 안내합니다. |
| 실패 | [ErrorState](src/components/ErrorState.tsx)가 오류와 재시도 버튼을 표시합니다. 내 공고에서 버튼을 누르면 `onRetry`로 전달한 `reload`를 호출합니다. |
| 빈 결과 | [EmptyState](src/components/EmptyState.tsx)가 홈에서는 첫 등록을 안내하고, 목록에서는 필터와 일치하는 공고가 없다고 알립니다. |
| 성공 | 홈과 목록은 [JobCard](src/components/JobCard.tsx)로 공고를 표시합니다. 상세는 지원 단계와 메모를, 수정은 기존 값으로 채운 폼을 표시합니다. |

### 공고 수정 흐름과 폼의 props·state

[JobEdit](src/pages/JobEdit.tsx)은 기존 공고를 `initialValue`로, 저장 함수를 `onSubmit`으로 [JobForm](src/components/JobForm.tsx)에 전달합니다.
폼은 편집 중인 값을 내부 state인 `draft`에 보관합니다. 공고 제목을 바꾸고 저장하는 과정을 따라가 보세요.

```mermaid
flowchart TD
    A["/jobs/:id/edit · JobEdit<br/>useJob(id)로 공고 조회"] --> B["JobForm<br/>initialValue로 draft 초기화"]
    B --> C["제목 입력 · onChange<br/>draft.title 갱신"]
    C --> D{"저장 시 검증"}
    D -->|오류| E["필드별 오류 표시"]
    D -->|통과| F["onSubmit → updateJob"]
    F -->|저장 실패| G["입력 유지 및 재시도 안내"]
    F -->|저장 성공| H["/jobs/:id · JobDetail<br/>재조회 후 새 제목 표시"]
```

- **검증** · 필수값이 공백이거나 입력한 URL이 올바른 HTTP(S) 주소가 아니면 [FormField](src/components/FormField.tsx)가 오류를 표시하고 폼이 첫 오류로 초점을 옮깁니다.
- **저장 중** · [updateJob](src/lib/jobs.ts)이 Supabase의 공고를 갱신하는 동안 `pending`으로 입력 영역과 [Button](src/components/Button.tsx)을 비활성화하고 ‘저장 중…’을 표시합니다. 처리 중인 요청이 있으면 추가 제출도 차단합니다.

### 조회 훅과 재시도

목록과 상세에 같은 로딩·오류 처리 코드를 반복하지 않도록 [useJobs와 useJob](src/hooks/useJobs.ts)이 `useJobQuery`를 공유합니다.
[AuthContext](src/auth/AuthContext.tsx)는 세션을 구독하고, [ProtectedRoute](src/auth/ProtectedRoute.tsx)는 계정이 바뀌면 하위 화면을 새로 만듭니다.

- `useEffect`의 의존성은 `[userId, load, empty, revision]`입니다. 로그인한 사용자의 화면이 열리면 조회하고, 계정이 바뀌면 새 사용자의 데이터를 읽습니다. `empty`는 목록의 빈 배열이나 상세의 `null`입니다.
- 상세 ID가 바뀌면 `useCallback`으로 만든 `load`가 바뀝니다. 재시도 버튼은 `reload()`를 호출해 결과를 비우고 `revision`을 올려 같은 대상을 다시 읽습니다.
- 공고 A를 열자마자 B로 이동한 경우, A의 응답이 나중에 도착해도 B를 덮어쓰지 않아야 합니다. 정리 함수가 이전 요청의 `active`를 끄고, 렌더링할 때도 현재 사용자와 조회 함수가 일치하는 결과만 표시합니다.

### 사용자 이벤트에 따른 화면 변화

| 이벤트 | 상태와 렌더링 변화 |
| --- | --- |
| 등록·수정 폼에서 마감일 입력 | [JobForm](src/components/JobForm.tsx)의 `draft.deadline`이 바뀌면 [DeadlineBadge](src/components/DeadlineBadge.tsx)가 저장 전에도 한국 날짜 기준 D-Day를 다시 표시합니다. |
| 내 공고 카드에서 단계 변경 | [StageSelect](src/components/StageSelect.tsx)가 새 단계를 전달합니다. [JobCard](src/components/JobCard.tsx)는 저장에 성공하면 `onSaved`를 호출하고, `replaceJob`이 해당 공고를 교체해 [Jobs](src/pages/Jobs.tsx)의 단계별 건수가 바뀝니다. |
| 내 공고에서 기술 태그 선택 | [SkillTag](src/components/SkillTag.tsx)가 선택한 기술을 전달하면 [Jobs](src/pages/Jobs.tsx)가 URL의 `skill`을 바꾸고 해당 기술을 가진 카드만 표시합니다. |

단계별 건수와 마감 집계는 필터 적용 전 전체 공고를 기준으로 합니다.
`useMemo`는 공고 배열이나 한국 날짜가 바뀔 때만 [집계 함수](src/lib/summary.ts)를 다시 실행하므로 필터 패널만 여닫을 때는 기존 값을 재사용합니다.

## 검증과 배포

```bash
npm test -- --run
npm run build
```

2026-12-31 로컬 검증에서 프론트엔드 테스트 211건, Python 테스트 38건(격리 DB 통합 12건 포함), SQL 검증 2종, 타입 검사와 프로덕션 빌드가 통과했습니다. 이번 변경은 운영 환경에 배포하지 않았습니다.
[폼 검증과 저장 재시도](src/pages/JobForm.test.tsx), [늦은 응답 무시](src/hooks/useJobs.test.tsx),
[필터와 집계 갱신](src/pages/Jobs.test.tsx)을 각각 테스트합니다.

Vercel에서 Vite 프로젝트로 설정하고 Supabase 공개 환경 변수 두 개를 등록합니다.
모의 분석을 사용하려면 빌드 환경에 `VITE_SKILLPATH_MODE=sample`을 지정하고 [분석 작업](deploy/README.md)을 실행합니다. 운영본은 여기에 `VITE_SKILLPATH_OWNER_GPU=1`을 지정해 서버에서 계정별 권한을 확인합니다.
보유 기술은 분석 설정과 관계없이 로그인한 계정의 Supabase 프로필에 저장합니다. 운영 빌드에서 분석 설정을 생략하면 공고 태그로만 비교합니다.
이전 버전에서 같은 탭에만 저장한 기술은 역량 비교에서 **임시 기술 가져오기**로 합친 뒤 **보유 기술 저장**을 눌러 계정에 반영할 수 있습니다.
[vercel.json](vercel.json)의 SPA 재작성 규칙이 상세 주소로 직접 들어온 요청을 앱에 전달합니다.
배포 후 [Supabase URL 설정](https://supabase.com/docs/guides/auth/redirect-urls)에 공개 주소와 허용할 복귀 경로를 등록합니다.
이메일 확인을 켜는 경우에는 허용한 주소로 확인 메일의 링크가 돌아오는지도 검증합니다.
