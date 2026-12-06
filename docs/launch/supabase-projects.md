# 스테이징·운영 Supabase 프로젝트 설정과 초기화 절차

- 상태: **대기: 소유자 준비.** 스테이징·운영 프로젝트는 아직 만들어지지 않았다(실제 연동 계획 Task 6 Step 0). 아래는 만든 뒤 실행자가 따를 절차이고, 확인 스크립트(`yarn check:auth-settings`)는 이미 있다.
- 이 문서는 "프로젝트마다 무엇이 켜져 있어야 하는가"와 "어떤 순서로 초기화하고 확인하는가"만 적는다. 비밀값은 어디에도 적지 않는다.
- Auth 응답 필드 이름과 출처: `docs/integrations/supabase-auth.md` 13장.

## 1. 프로젝트별 설정 표

| 항목 | 개발 | 스테이징 | 운영 |
|---|---|---|---|
| 지역 | 서울 | 서울, Pro | 서울, Pro |
| 이메일 로그인 제공자 | 켬 (가짜 로그인이 씀) | **끔** | **끔** |
| 휴대폰 로그인 제공자 | 끔 | 켬 (Task 11 뒤) | 켬 (Task 11 뒤) |
| 카카오 로그인 제공자 | 끔 | 켬 (Task 12 뒤) | 켬 (Task 12 뒤) |
| 익명 로그인 | 끔 | 끔 | 끔 |
| 토큰 서명 키 | 비대칭 ES256 | 비대칭 ES256 | 비대칭 ES256 |
| 리디렉션 허용 주소 | - | `cora://login-callback` | `cora://login-callback` |
| Storage 전역 업로드 한도 | - | 300MB 이상 (`drafts` 버킷) | 300MB 이상 |
| Auth 요청 한도 (문자 발송 시간당) | 기본 | 소유자가 정함 | 소유자가 정함 |
| 읽기 전용 DB 역할 | - | 있음 | 있음 |
| 확인 명령의 `CHECK_EXPECT` | `dev` | `staging` | `prod` |

- 이메일 제공자를 끄는 이유: 출시 상태에서는 휴대폰과 카카오로만 가입·로그인한다. 켜져 있으면 누구나 이메일로 계정을 만들 수 있다.
- 개발만 이메일이 켜져 있다: 개발 가짜 로그인(`yarn seed:dev`의 계정)이 이메일·비밀번호를 쓴다.
- 비대칭 서명 키가 아니면(레거시 HS256) 서버가 JWKS로 토큰을 검증하지 못해 사용자가 모두 401을 받는다. 배포 직후 확인 스크립트가 이를 잡는다.
- 값(주소, 키, 비밀번호)은 호스팅의 비밀 저장소와 로컬 `api/.env.staging`·`api/.env.production`에만 둔다. 이 파일들은 `.gitignore`의 `.env.*`가 막고, 키 이름만 담은 `.env.<환경>.example`은 `!.env.*.example`로 커밋할 수 있다. 에이전트는 이 파일을 읽지 않는다.

## 2. 소유자가 준비할 것 (Step 0)

1. 서울 지역 Pro 프로젝트 둘: 스테이징, 운영.
2. 각 프로젝트에서 이메일 제공자 끔, 익명 로그인 끔, 비대칭 서명 키(ES256)로 전환.
3. Redirect URLs 허용 목록에 `cora://login-callback` 추가.
4. Storage 전역 업로드 한도를 300MB 이상으로 올림.
5. Auth 요청 한도(문자 발송 시간당)를 정함.
6. 읽기 전용 DB 역할. SQL은 실행자가 준비하고 소유자가 SQL 편집기에서 실행한다(아래 4장).
7. 비밀값은 소유자가 호스팅 비밀 저장소와 로컬 `api/.env.staging`·`api/.env.production`에 넣는다.

## 3. 초기화와 확인 순서 (Step 5, 소유자 확인 후)

**대기: 소유자 준비.** 소유자가 2장을 마쳤다고 답하고 각 명령을 허락한 뒤에만 한다. 원격에 영향을 주는 일이라 명령마다 확인받는다. 운영 DB에는 `yarn test:db`, `yarn test:e2e`, `yarn seed:dev`를 돌리지 않는다.

프로젝트(스테이징 먼저, 그다음 운영)마다 `api/`에서 같은 순서로 한다. 값은 명령에 직접 적지 말고 소유자의 셸에서 해당 환경 파일을 불러 넣는다.

1. **마이그레이션.** `DIRECT_URL`은 세션 풀러(포트 5432)이고 `?schema=public`을 명시한다(트랜잭션 풀러 6543은 마이그레이션에 쓰지 않는다). `DATABASE_URL`도 필요하다(Prisma 스키마가 둘 다 읽는다).
   `yarn prisma migrate deploy`
   `migrate dev`는 쓰지 않는다. 새 프로젝트라 `public`은 비어 있고, 마이그레이션 SQL은 `public.`을 직접 쓰지 않으므로 `schema=public`이 기본 스키마가 된다.
2. **Storage 버킷.** `yarn setup:supabase`
   **막힘:** 이 스크립트는 `NODE_ENV=development`이고 `SUPABASE_URL`이 `seed/dev-project.json`의 개발 프로젝트일 때만 돈다(`assertDevTarget`). 스테이징·운영에는 그대로 쓸 수 없다. 다음 중 하나를 소유자가 정한다: (가) 스크립트에 스테이징·운영용 대상 확인을 따로 추가(추천: 환경 이름과 프로젝트 ref를 같이 확인), (나) 대시보드에서(이름은 `api/src/core/integrations/storage/storage.port.ts`의 상수에서 읽는다. 문서의 목록이 어긋나면 그 파일이 맞다) 버킷 `photos`, `evidence`, `portfolio`, `drafts`를 손으로 만들고 설정(크기 한도, 허용 형식, 공개 여부)을 `api/scripts/setup-supabase.ts`와 같게 맞춤. 결정 전에는 이 단계를 하지 않는다.
3. **RLS 확인(읽기 전용).** 읽기 전용 역할의 세션 풀러 주소를 `DIRECT_URL`로 주고 `yarn check:rls`. 모든 테이블에 RLS가 켜져 있고 정책이 0개여야 통과한다.
4. **인증 설정 확인.**
   `CHECK_SUPABASE_URL=<프로젝트 URL> CHECK_SUPABASE_PUBLISHABLE_KEY=<공개 키> CHECK_EXPECT=staging yarn check:auth-settings` (운영은 `prod`)
   통과하면 `인증 설정이 기대와 같아요.`가 나온다. 문제가 있으면 문제 목록을 출력하고 종료 코드 1이다.
   - 공개 키는 앱에도 들어가는 공개 값이다(Supabase publishable key). 서비스 역할 키를 쓰지 않는다.
   - 휴대폰·카카오 제공자는 Task 11~13을 마친 뒤에야 켠다. 그 전에는 기대값을 덮어쓴다: `CHECK_EXPECT_PHONE=false CHECK_EXPECT_KAKAO=false`. 하나씩 켜는 동안 `CHECK_EXPECT_PHONE`·`CHECK_EXPECT_KAKAO`에 `true`/`false`를 따로 준다. 출시 직전에는 덮어쓰기를 모두 빼고 한 번 더 돌린다.
5. 결과(통과 여부, 문제 목록, 날짜)를 아래 5장에 적는다. 키·주소·비밀번호는 적지 않는다.

## 4. 읽기 전용 DB 역할

`yarn check:rls`는 읽기만 하므로 운영에는 쓰기 권한이 없는 역할로 연결한다. SQL(역할 이름, 비밀번호는 소유자가 정한다. 비밀번호는 문서에 적지 않는다):

```sql
-- 읽기 전용 점검용 역할. 시스템 카탈로그(pg_class, pg_policies)는 기본으로 읽을 수 있어
-- 앱 데이터에 대한 권한을 주지 않아도 check:rls가 돈다.
CREATE ROLE cora_readonly LOGIN PASSWORD '<소유자가 정한 값>';
GRANT CONNECT ON DATABASE postgres TO cora_readonly;
ALTER ROLE cora_readonly SET default_transaction_read_only = on;
```

- 이 SQL은 아직 실행하지 않았다. 소유자가 SQL 편집기에서 실행한다.
- Supabase 세션 풀러의 사용자 이름은 `cora_readonly.<project-ref>` 형식이다. 실제 접속 문자열은 소유자가 만들어 `DIRECT_URL`에 넣는다. **[확인 필요]** 새 역할이 풀러로 로그인되는지는 프로젝트를 만든 뒤 한 번 관찰한다.
- `check:rls`가 쓰는 질의(`api/scripts/rls-queries.js`)가 이 역할로 결과를 제대로 돌려주는지도 그때 확인한다. **[확인 필요]**

## 5. 실행 기록

| 날짜 | 프로젝트 | 단계 | 결과 |
|---|---|---|---|
| (대기) | 스테이징 | 마이그레이션, 버킷, check:rls, check:auth-settings | 소유자 준비 대기 |
| (대기) | 운영 | check:rls, check:auth-settings (마이그레이션·버킷 포함) | 소유자 준비 대기 |
