# JobTrack 분석 실행과 개인 서버 이전

현재 브라우저는 Supabase Auth와 데이터 API를 사용합니다. 정적 파일은 Nginx로 제공할 수 있고, 분석 작업은 일반 PostgreSQL에 직접 연결합니다. 전체 이전 시 새 로그인 서비스와 데이터 API를 구현하고 [브라우저 연결 모듈](../src/providers/index.ts)을 교체해야 합니다.

## 1. 공고 분석 실행

### 준비

- 저장소 루트에서 실행합니다. PostgreSQL 15 이상, Python 3.11, uv를 사용합니다.
- Supabase 프로젝트에는 [001](../supabase/migrations/001_personal.sql), [002](../supabase/migrations/002_skills.sql), [003](../supabase/migrations/003_analysis.sql), [004](../supabase/migrations/004_local_analysis.sql), [005](../supabase/migrations/005_recommendations.sql)를 순서대로 적용합니다. 이미 적용한 파일은 건너뜁니다. 일반 PostgreSQL은 아래 3절부터 시작합니다.
- 기존 분석 서비스는 **DB 005 → 워커 → 웹 앱** 순서로 갱신합니다. 004까지 적용된 DB는 새 워커가 보내는 추천 버전과 개인별 대표명을 저장할 수 없습니다. 기존 워커의 실행 권한은 유지됩니다. 이전 추천은 사용자가 상세에서 **추천 갱신**을 누르면 해당 공고의 추출 결과로 다시 계산합니다.
- [worker-role.sql](worker-role.sql)을 DB 관리자로 한 번 실행합니다. 별도 로그인 역할을 만든 뒤 `jobtrack_worker` 역할만 부여합니다. 이 역할은 작업 가져오기와 결과 저장 함수만 실행합니다. DB 소유자나 관리자 계정으로 상시 실행하지 마세요.
- 작업 전용 DB 연결 문자열을 서버 환경 변수 `JOBTRACK_DATABASE_URL`에 주입합니다. DB 주소, 인증 정보와 AWS 자격 증명은 서버에서만 관리합니다. Vite 환경 변수와 명령 이력에 넣지 않습니다.
- 별도로 준비한 SkillPath 체크아웃에서 `backend.api`, `backend.plan`, `pipeline.aliases`를 가져옵니다. 로컬 과정 검증은 해당 프로젝트가 사용하는 별칭 사전과 AWS Skill Builder 과정 표에 의존합니다. 이 저장소에는 원본과 과정 표를 복사하지 않습니다.

### 모의 분석

개발 서버는 기본적으로 모의 분석을 사용합니다. 프로덕션 빌드에서 모의 분석을 사용하려면 `VITE_SKILLPATH_MODE=sample`을 지정합니다.
아래 작업을 실행할 서버가 없으면 `tags`로 설정해 계정별 보유 기술과 공고 태그만 비교할 수 있습니다. 이때 002까지 적용합니다. 태그 비교는 [공개 별칭](../src/lib/skillAliases.json)만 사용합니다. 분석 결과에는 워커가 사용자별로 계산한 기술 대표명을 사용합니다.
프로덕션 빌드에서 해당 변수를 생략하면 `tags`로 동작합니다. 모든 모드에서 보유 기술은 계정별로 DB에 저장하므로 002까지 적용해야 합니다.
Vercel에서는 다음 Git 배포에도 모의 분석이 유지되도록 프로젝트의 Production 환경 변수에 `VITE_SKILLPATH_MODE=sample`을 등록합니다.

```bash
export PYTHONPATH="$(realpath ../../skillpath-ai)"
export PYTHONDONTWRITEBYTECODE=1
export BEDROCK_MOCK=1
uv run --python 3.11 worker/run.py --mode sample --limit 10
```

1. 역량 비교에서 보유 기술에 `AWS, Linux`를 저장합니다.
2. 직무가 `클라우드 엔지니어`이고 본문이 아래와 같은 테스트 공고를 등록한 뒤 상세에서 분석을 요청합니다.

   ```text
   [자격요건]
   AWS, Linux, Kubernetes
   ```

3. 위 명령을 실행합니다. 한 번에 최대 10건을 처리하고 종료합니다. 자동 처리하려면 같은 명령을 서버의 예약 작업에 등록합니다. 대기 중인 결과를 화면에서 주기적으로 조회합니다.
4. 필수 2/3과 Kubernetes 추천을 확인합니다. 보유 기술에 Kubernetes를 추가하고 작업을 다시 실행하면 필수 3/3이 됩니다. 개인 메모만 수정하면 분석 작업이 생기지 않습니다.

[분석 어댑터](../worker/skillpath.py)는 `extract_posting`의 근거를 본문과 대조하고, 확실한 부족 기술만 `get_recommendations`에 넘깁니다. SkillPath는 요청당 최대 3개 기술을 다룹니다. 필수 기술을 앞에 놓고, `study_order`로 중복·불확실한 과정을 제외한 수강 순서를 정합니다. 지원 직무는 클라우드 엔지니어와 AI 엔지니어입니다.

공고 본문·출처 ID가 바뀌면 다시 추출하고 보유 기술이나 직무만 바뀌면 기존 추출을 재사용합니다. 본문을 비우면 요청을 취소합니다. 직접 등록한 공고는 개별 사본별로 분리합니다. 서버가 같은 원본으로 확인한 사본만 추출 결과를 공유할 수 있습니다. 현재 공통 원본은 통합 테스트에서 검증하며 자동 수집은 P4 범위입니다. 추천 결과와 보유 기술은 공유하지 않습니다.

### 개인 GPU 분석

`local` 모드는 홈서버에서 SkillPath의 추출 프롬프트와 검증 코드를 사용합니다. 사용자가 분석을 요청한 공고 본문만 SSH 표준 입력으로 모델에 전달합니다. 개인 메모와 보유 기술은 보내지 않습니다. 부족 기술 계산과 과정 추천은 홈서버에서 실제 SkillPath 과정표를 사용합니다. `BEDROCK_MOCK=1`로 AWS 호출을 끕니다.

1. GPU 서버에서 Ollama를 `127.0.0.1:11434`에 유지하고 모델을 설치합니다. 서버에 `curl`이 필요합니다. 홈서버의 워커 계정에서 GPU 서버로 비대화형 SSH 접속이 가능해야 합니다. 검증한 SSH 별칭에 같은 서버의 호스트 키를 등록합니다. 두 경로 모두 이 이름으로 호스트 키를 검사합니다.
2. 홈서버에서 `~/.config/jobtrack/gpu.toml`에 아래처럼 설정합니다. 주소와 모델은 예시입니다. 다른 경로는 `JOBTRACK_LLM_CONFIG`로 지정합니다. 이 파일에는 키나 암호를 넣지 않습니다. LAN 주소가 바뀌지 않도록 DHCP 예약을 권장합니다.

```toml
network = "lan"
ssh_host = "gpu-server"
model = "gemma4:26b"
lan_ip = "192.168.1.100"
tailscale_ip = "100.80.0.2"
```

3. 저장소 루트에서 가상 공고와 로컬 과정표로 연결을 점검합니다. 아래 두 명령 모두 DB를 사용하지 않습니다.

```bash
export PYTHONPATH="$(realpath ../../skillpath-ai)"
export PYTHONDONTWRITEBYTECODE=1 BEDROCK_MOCK=1
uv run --python 3.11 worker/run.py --mode local --check
JOBTRACK_LLM_NETWORK=tailscale uv run --python 3.11 worker/run.py --mode local --check
```

4. 004를 적용하면 GPU 허용 목록은 비어 있습니다. DB 관리자가 확인한 계정의 UUID로만 아래 SQL을 실행합니다. 허용 목록과 서버 접속 정보는 브라우저에 넣지 않습니다.

```sql
insert into jobtrack_private.local_analysis_users (user_id)
values ('<confirmed-user-uuid>'::uuid) on conflict do nothing;
```

5. 운영 빌드는 `VITE_SKILLPATH_MODE=sample`에 `VITE_SKILLPATH_OWNER_GPU=1`을 추가합니다. 기존 배포본은 계속 모의 모드를 인식합니다. 새 빌드에서는 `VITE_SKILLPATH_MODE=local`만 지정해도 같은 방식으로 계정별 권한을 조회합니다. 조회 실패 시에는 요청을 보류합니다. DB는 요청 등록과 대기 작업 인수 시 허용 목록을 다시 검사합니다.
6. 일반 계정용 모의 작업과 허용 계정용 GPU 작업을 별도 프로세스로 실행합니다. `SKILLPATH_HOME=1`은 홈서버용 SkillPath 코드가 있는 GPU 작업에서만 사용합니다. 아래 명령은 앞에서 설정한 기본 SkillPath 체크아웃과 워커 DB 연결을 사용합니다. 한 번만 처리하려면 `--poll-seconds 12` 대신 `--limit 10`을 사용합니다.

```bash
# Run each process in its own service.
uv run --python 3.11 worker/run.py --mode sample --poll-seconds 12
uv run --python 3.11 worker/run.py --mode local --poll-seconds 12
```

모드별 추출 결과는 분리합니다. GPU 접근을 해제하려면 관리자가 해당 UUID의 허용 행을 삭제합니다. 이미 인수한 요청은 끝까지 처리될 수 있습니다. 권한이 바뀌면 화면은 다음 대기 확인 때 조회를 멈춥니다. 다른 모드로 새로 요청하지 않은 채 권한을 복구하면 기존 대기 건을 다시 인수할 수 있습니다. 긴급 중단 시에는 GPU 작업 프로세스도 중지합니다. 웹을 이전 Vercel 배포로 되돌려도 계정 데이터와 허용 목록은 유지됩니다.

**연결 경로 전환**은 홈서버의 `gpu.toml`에서 `network`만 `"lan"` 또는 `"tailscale"`로 바꾸면 다음 작업 조회부터 반영됩니다. 환경 변수 `JOBTRACK_LLM_NETWORK`가 있으면 파일보다 우선합니다. 경로 전환에는 DB 변경과 웹 재배포가 필요 없습니다. 선택한 경로로 연결하지 못하면 다른 경로나 Bedrock으로 전송하지 않습니다. 연결 복구 후 실패한 공고의 상세 화면에서 다시 시도합니다.

### 실시간 분석

`sample`은 로컬 키워드 추출과 과정 표를 사용합니다. 실시간 분석은 AWS 비용이 발생할 수 있고 본문과 부족 기술을 외부 모델에서 처리합니다. 해당 본문의 처리 권한과 서비스의 호출 한도, 예산을 먼저 확인합니다.

- 서버에 SkillPath의 실제 모델·리전, 과정 Knowledge Base와 AWS 접근 환경을 구성합니다. 접근 권한이 있는 서버에서 `BEDROCK_MOCK=0`과 `--mode live`를 함께 사용하고, 실행 환경에 SkillPath의 실시간 의존성인 `boto3` 등을 제공합니다.
- 프론트엔드는 `VITE_SKILLPATH_MODE=live`로 다시 빌드합니다. 모의 분석에서 전환해도 새 요청이 있어야 실시간 분석에 들어갑니다. 서로 다른 모드의 작업과 캐시는 섞이지 않습니다.
- 만료된 작업은 20분 후 다시 가져올 수 있습니다. 그 사이 본문이나 프로필이 바뀌면 이전 작업의 결과를 버립니다. 실패한 경우 공고 상세의 다시 시도로 요청합니다.

### 직무별 수요 자료

[기본 파일](../public/data/demand.json)은 합성 자료입니다. 실제 집계는 다음처럼 공개 경로 밖에서 검토합니다. 출력 파일이 이미 있으면 중단됩니다.

```bash
uv run --python 3.11 worker/export_demand.py \
  "${PYTHONPATH}/outputs/aws-migration/20261126T045745Z/local" \
  --backup-date 2026-11-26 --output docs/demand-review.json
```

출력은 직무 코드·이름, 백업일, 총 공고 수와 기술별 공고 수로 제한됩니다. 백업일은 게시일과 다릅니다. 팀 집계의 재배포 범위가 확인되면 검토한 파일로 `public/data/demand.json`을 교체하고 다시 빌드합니다.

## 2. Vercel에서 개인 서버로 정적 파일 이전

```bash
npm ci
npm run build
```

Nginx에서 사이트의 `root`를 `dist/`로 지정하고 해당 `server` 블록 안에 [nginx.conf](nginx.conf)를 포함합니다. HTTPS를 설정하고 `nginx -t`로 검사합니다. `/jobs/:id`와 `/skills`를 직접 열어 새로고침하고 없는 정적 파일은 404로 응답하는지 확인합니다. Supabase Auth를 계속 쓰는 기간에는 새 사이트의 로그인 복귀 주소도 허용합니다.

## 3. Supabase에서 일반 PostgreSQL로 이전

### 새 데이터베이스

별도의 빈 PostgreSQL 환경에서 관리자로 실행합니다. 아래 첫 파일은 전용 클러스터에 `anon`, `authenticated` 역할과 UUID 연결용 `auth.users` 테이블을 만듭니다. 기존 Supabase에는 실행하지 않습니다. `psql`의 접속 대상을 새 DB로 지정한 상태에서 진행합니다.

```bash
psql -X -v ON_ERROR_STOP=1 \
  -f deploy/postgres.sql \
  -f supabase/migrations/001_personal.sql \
  -f supabase/migrations/002_skills.sql \
  -f supabase/migrations/003_analysis.sql \
  -f supabase/migrations/004_local_analysis.sql \
  -f supabase/migrations/005_recommendations.sql \
  -f deploy/worker-role.sql \
  -f supabase/tests/ownership.sql \
  -f supabase/tests/skills.sql
```

### 로그인과 데이터 API 전환

1. 새 인증 서비스의 검증된 사용자와 기존 계정 UUID를 연결합니다. [postgres.sql](postgres.sql)의 `auth.users`는 UUID만 보관합니다. 비밀번호와 기존 세션은 이전하지 않습니다. 새 로그인 수단을 등록하고 다시 로그인하는 절차가 필요합니다.
2. API는 인증을 마친 세션에서 기존 UUID를 결정합니다. 브라우저가 보낸 사용자 ID를 권한의 근거로 쓰지 않습니다. DB 연결은 소유권과 RLS 우회 권한이 없고 `authenticated`로 전환할 수 있는 전용 계정으로 제한합니다. DB를 브라우저에 직접 노출하지 않습니다.
3. 요청마다 한 트랜잭션에서 아래와 같이 역할과 검증된 사용자 정보를 설정합니다. `$1`은 서버가 매핑한 UUID 바인딩입니다. 트랜잭션이 끝나면 연결 풀에서 해당 사용자의 정보도 해제됩니다.

   ```sql
   begin;
   set local role authenticated;
   select set_config('request.jwt.claims',
     json_build_object('sub', $1::uuid, 'is_anonymous', false)::text, true);
   select * from public.jobs order by created_at desc;
   commit;
   ```

4. [providers](../src/providers/index.ts)의 네 모듈을 새 API용 구현으로 교체합니다. `session`은 로그인 상태 구독·가입·로그인·로그아웃을 담당하고 `jobs`는 등록 키를 유지한 CRUD, `interests`는 관심 조건, `skills`는 프로필 조회·저장과 분석 요청·결과 조회를 담당합니다. 분석 요청은 공고 UUID·수정 시각·동의한 모드만 전달합니다. 개인 메모는 작업에 들어가지 않습니다.
5. 새 구현에서 Supabase 전용 의존성과 환경 설정을 제거한 뒤 브라우저에서 외부 인증·데이터 API 호출이 남아 있지 않은지 확인합니다.

### 데이터 복사와 전환

원본은 최소 002까지, 대상은 005까지 적용합니다. 원본은 전체 행을 읽을 수 있고 대상은 전체 행을 삽입할 수 있는 이전 전용 접속을 사용합니다. 계정별 UUID를 먼저 대상 `auth.users(id)`에 등록합니다. 두 연결 문자열은 서버의 `JOBTRACK_SOURCE_DATABASE_URL`과 `JOBTRACK_TARGET_DATABASE_URL`로 주입합니다. 시스템에 libpq가 필요합니다.

```bash
uv run --python 3.11 deploy/transfer.py
```

[이전 도구](transfer.py)는 원본을 읽기 전용으로 열고 하나의 스냅샷에서 `jobs`, `interests`, `profiles`만 복사합니다. 데이터와 시각, 등록 키를 보존하고 건수만 출력합니다. 대상이 비어 있지 않거나 계정 연결이 누락되면 중단하고 전체 복사를 롤백합니다. 분석 작업과 캐시는 옮기지 않으므로 새 서비스에서 사용자별로 분석을 다시 요청합니다.

전환 직전에는 원본 쓰기와 분석 작업을 잠시 중단하고 백업을 확보합니다. 복사 후 사용자별 건수, 두 계정의 상호 접근 차단, CRUD, 로그인 복귀와 분석 요청을 확인합니다. 확인이 끝나면 `jobtrack.ilhyeon.com`만 새 서비스로 전환합니다. 쓰기를 재개하기 전 문제가 발견되면 기존 주소와 서비스로 복귀합니다. 새 서비스가 쓰기를 받은 뒤에는 신규 변경분을 먼저 대조합니다.

## 4. 로컬 검증

```bash
npm test -- --run
npm run build
uv run --python 3.11 python -m unittest discover -s worker/tests
```

DB 통합 테스트는 `JOBTRACK_TEST_DATABASE_URL`이 없으면 건너뜁니다. 별도 빈 테스트 DB에 위 스키마를 설치하고 해당 변수에 관리자 연결을 지정한 뒤 SkillPath와 로컬 과정 표가 있는 환경에서 다음 명령을 실행합니다. 테스트 데이터는 롤백합니다.

```bash
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH="$(realpath ../../skillpath-ai)" \
  uv run --python 3.11 --with 'psycopg[binary]>=3.2,<4' \
  python -m unittest discover -s worker/tests
```
