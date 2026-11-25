# 관리자 웹 (11/23 회의 반영 (다)) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] **Step N**`) syntax for tracking.

**Goal:** 교수·PM 같은 비개발자가 브라우저로 협업·신고·정산을 보고, 기존 운영 명령을 버튼으로 실행하고, 분쟁 중인 대화방에 "Cora 운영팀"으로 말할 수 있게 한다. 운영자 인증은 보안 기본선(서버 세션 쿠키, TOTP, IP 허용 목록, 감사 기록)을 따른다.

**Architecture:** 새 서버 모듈 `api/src/admin/`이 `/admin/api/*`를 열고(운영자 전용 가드, Supabase 가드는 `@Public()`으로 건너뜀), Nest가 `api/admin-web/`의 손으로 쓴 정적 HTML·JS·CSS를 `/admin`에서 내준다. 운영 명령은 새 로직 없이 `parseOpsArgs` → `OpsRunner.execute`를 그대로 부른다. 운영팀 메시지는 `SYSTEM` 안내 줄의 새 코드 `OPERATOR_NOTE`라 앱 변경이 없다.

**Tech Stack:** 앞 계획들과 같다. **새 패키지 없음**(`NestExpressApplication.useStaticAssets` 정적 서빙, Node 내장 `crypto`(scrypt·HMAC·randomBytes)·`net.BlockList`). 웹은 프레임워크·번들러 없는 바닐라 JS(ES 모듈).

**Spec:** `docs/superpowers/specs/2026-11-25-meeting-1123-admin-web-design.md`(Ruling R1~R14, 문구는 모두 `[제안]`) · 우선 규칙: `2026-11-11-collaboration-common-model.md`(2장 "운영자의 개입" 2026-11-25 개정, 19장) · 보안 기준: Vince_Wiki `wiki/patterns/security-baseline.md`, `logging.md`

**구현 에이전트:** 코드를 쓰는 하위 에이전트는 **Sonnet 5.5, effort high**. 작업마다 구현 에이전트 하나 + 검토 에이전트 하나. 주 에이전트는 조율만 한다.

**선행 조건:** 공통 기반, 2~6번 계획, 가게 흐름 개정, 11/19 회의 반영이 `main`에 있다. 11/23 회의 (가) 묶음(협업 규칙·방을 오퍼 단위로)과 (나) 탐색·프로필 계획이 끝나 있는 것을 권장한다(실행 순서는 C1 → C2 → A. 아래 "다른 계획과 겹치는 곳" 표를 지킨다).

**실행 방식(교차 검토 C-2):** 기본은 직렬이다. 병렬은 소유자가 승인한 worktree + 별도 테스트 스키마(`cora_test_pN`)일 때만 한다. **`prisma migrate dev`는 쓰지 않는다**(같은 개발 DB를 쓰는 다른 세션의 마이그레이션을 drift로 보고 DB 리셋을 묻는다). 마이그레이션 SQL은 손으로 쓰거나 `prisma migrate diff`로 만들고, 개발 DB 적용은 조율 세션이 정한 순서로 `prisma migrate deploy`만 한다. 이 계획은 다른 묶음(C1·C2·D)이 남긴 미커밋 변경이 있는 작업 트리에서 시작하지 않는다.

Ruling: 병렬 실행을 기본으로 허용하지 않고 `migrate dev`를 금지한다 — 같은 `main` 폴더·같은 `schema.prisma`에서 두 세션이 `prisma generate`·`migrate dev`를 돌리면 남의 미커밋 모델이 내 마이그레이션에 섞이고, 개발 DB가 하나라 먼저 적용된 쪽 때문에 다른 쪽이 리셋을 묻는다 — 틀리면(병렬이 필요했다면) 소유자가 worktree·`cora_test_pN`을 승인하는 한 단계가 더 생길 뿐 코드는 그대로다.

## 소유자 준비·승인

| 단계 | 필요한 것 | 없으면 |
|---|---|---|
| Task 2(마이그레이션 적용), Task 5~8(e2e) | 조율 세션의 `cora_test` 사용 허락. 개발 DB 적용은 조율 세션이 `prisma migrate deploy`로 한다 | 마이그레이션 SQL·`prisma generate`·타입 검사·DB 없는 단위 시험까지만 하고 멈춘다 |
| 병렬 실행(다른 계획과 같은 시기에 돌리기) | 소유자가 승인한 worktree + 별도 테스트 스키마 | 직렬로 한다(C1 → C2 → A) |
| Task 12(로컬 수동 확인) | 소유자가 `api/.env`에 `ADMIN_WEB_ENABLED=on`, `ADMIN_TOTP_KEY`(openssl rand -base64 32) 값을 넣음 | 비밀값 파일을 읽지 않는다. 키가 없어 실패하면 어떤 키가 필요한지 알리고 멈춘다 |
| 운영·스테이징에서 켜기 | **소유자 승인**(설계 Q1~Q5: 역할 배분, IP 목록, 켜는 시점, 알림 끄기 무시, TOTP 필수) | 이 계획에서는 켜지 않는다. 기본값 off |

## DB·마이그레이션 영향

- additive만: enum `operator_role`, 테이블 `operators`·`operator_sessions`(RLS 켬, 정책 없음), `ops_audit_logs.operator_id uuid null`(fk). 지우거나 바꾸는 칸 없음.
- 직접 SQL에 `public.`을 쓰지 않는다.
- **`prisma migrate dev` 금지.** SQL은 손으로 쓰거나 `prisma migrate diff --from-migrations … --to-schema-datamodel …`로 만든다. 폴더 이름의 시각은 커밋 순서와 같게 한다. 적용은 `prisma migrate deploy`만, 개발 DB는 조율 세션이 한다.
- `cora_test` 독점이 필요한 단계: Task 2(마이그레이션), Task 5~8의 `yarn test:e2e`/`yarn test:db`. 조율 세션 허락 뒤에만 돌린다.

## 다른 계획과 겹치는 파일·인터페이스

| 파일·인터페이스 | 이 계획 | 겹치는 계획 | 규칙 |
|---|---|---|---|
| `api/src/conversations/system-lines.ts`(`SystemCode`, `SYSTEM_CODES`, `renderSystemLine`) | `OPERATOR_NOTE` 한 줄씩 추가(Task 8) | 협업 규칙 2(C2: `OFFER_SENT`·`OFFER_VERSION`·`OFFER_ENDED`) | 세 곳(타입, 배열, 문구 분기) 모두 **끝에 줄만 더한다.** C2가 먼저 끝난 상태에서 시작하므로 C2의 줄 뒤에 이어 쓴다. 충돌하면 멈추고 조율 세션에 묻는다 |
| `api/src/conversations/message-notifier.ts`(`onCreated`의 `SYSTEM` 제외 분기, `:88`) | `OPERATOR_NOTE` 푸시 예외(Task 8) | C2(`MessageCreated.collaborationId`를 `string \| null`로 바꿈, 제안 읽음) | C2 뒤에 고친다. 예외 분기는 협업 id에 기대지 않고 메시지의 `systemCode`만 본다(오퍼 단계 방은 협업 id가 null이다). 같은 함수를 둘 다 고쳐야 하면 조율 세션에 묻는다 |
| `api/src/ops/ops.repository.ts` `readConversation`·`collaborationIdOfConversation` | 고치지 않는다(설계 6.3 K2) | (가) 묶음이 방을 오퍼 단위로 바꾸며 고친다 | 이 계획은 이 두 함수의 반환 모양에만 기댄다 |
| `api/src/ops/{command-specs,ops-args,ops.runner,ops.service}.ts` | `cliOnly`, `operatorId`, `post-note`, `operator-*` | C1(`resolve-delivery`), 탐색·프로필 계획 D(`clear-creator-text`) | (1) `COMMAND_SPECS` 배열 **끝**에 더한다. (2) `ops.runner.ts`의 `dispatch` switch(`:79-125`)는 세 계획이 모두 `case`를 더하는 곳이다. 끝에 이어 쓰고, `default`("모르는 명령이에요") 앞에 둔다. 명령마다 `case`가 없으면 CLI·웹 둘 다 동작하지 않는다. (3) `execute`의 보안 로그 `target` 후보(`:35-42`)에는 `post-note`의 `--conversation`이 이미 들어 있어 A는 더하는 것이 없다. `clear-creator-text`의 `--user`는 D가 더한다. (4) `OpsActor`(`ops.service.ts:75`, 지금 `{ operator, reason }`)에 A가 `operatorId?`를 더한다. C1·D의 새 서비스 메서드는 칸을 따로 받지 말고 `actor: OpsActor` 그대로 받아야 A의 칸이 따라간다 |
| `api/src/ops/ops.repository.ts` `writeAudit` | `operator_id`를 받아 저장 | C2(`readConversation` 멤버 기준 수정) | 다른 함수라 줄 충돌이 없다. `writeAudit`의 인자 모양은 A만 바꾼다 |
| `api/src/config/env.ts`, `api/.env.example` | `ADMIN_*` 세 키 | 모든 계획 | 키 묶음 하나를 한 곳에 붙여 넣는다 |
| `api/prisma/schema.prisma`, 마이그레이션 | 새 모델 2개, `OpsAuditLog.operatorId` | (가)·납품 확인 묶음 | 마이그레이션 폴더 이름의 시각은 커밋 순서와 같게, 만들기 직전에 `ls`로 확인. 적용은 `migrate deploy`만 |
| `docs/superpowers/specs/2026-11-11-collaboration-common-model.md` 125행 | 이미 개정됨(설계 커밋) | (가) 묶음은 다른 줄 | 이 계획은 다시 고치지 않는다 |

## Global Constraints

앞 계획들의 Global Constraints가 모두 적용된다. 이 계획에서 더해지는 것:

- **새 패키지·빌드 도구 금지.** `cookie-parser`, `otplib`, `qrcode`, `@nestjs/serve-static`, 번들러 등을 들이지 않는다. 쿠키 헤더는 직접 읽는다(작은 순수 함수 + 시험). `express`도 직접 import하지 않는다(직접 의존성이 아니다. 정적 서빙은 `useStaticAssets`).
- 비밀값 파일(`api/.env`, `app/config/dev.json`)을 읽지 않는다. 암호·TOTP 코드·설정 코드·세션 토큰·쿠키를 로그·감사 기록·오류 응답에 넣지 않는다(시험으로 확인).
- 모든 `/admin/api/*` 핸들러는 `@Public()`과 운영자 가드를 함께 단다. 운영자 가드 없는 `@Public()` 관리자 핸들러가 생기면 Task 5의 메타데이터 시험이 실패해야 한다.
- 운영 명령의 돈 규칙을 웹 쪽에 다시 쓰지 않는다. 웹 명령은 반드시 `parseOpsArgs` → `OpsRunner.execute`를 지난다.
- 시각은 `Clock`, 무작위 값은 주입 가능한 함수로(시험이 고정한다).
- 화면 문구는 설계 문서의 `[제안]` 문구를 그대로 쓴다. 웹 색은 `app/lib/core/theme`의 토큰 값을 CSS 변수로 옮긴 것만 쓴다.
- 앱(Flutter) 코드는 고치지 않는다. 시연 앱(`app/lib/features/demo/**`)도 고치지 않는다.
- 작업 트리의 남의 미커밋 변경(예: `app/test/features/production/draft_upload_view_model_test.dart`)을 건드리지 않는다. 내 파일만 `git add <경로>`.
- 브랜치를 만들지 않고 `main`에 작업마다 커밋. push는 하지 않는다.

## Review Focus

1. **인증 우회**: 세션 없음·만료·꺼진 계정·앱 사용자 JWT로 `/admin/api`에 들어올 수 없다. `@Public()`만 붙은 관리자 핸들러가 없다. (T5)
2. **권한**: VIEWER는 쓰기 명령 403, OPERATOR는 돈 명령 403, `cliOnly` 명령은 웹에서 404. 클라이언트가 보낸 `operator`·역할 값은 무시된다. (T7)
3. **CSRF·출처**: `X-Cora-Admin` 헤더 없거나 `Origin`이 다른 POST·DELETE는 403. 쿠키는 `HttpOnly; Secure; SameSite=Strict; Path=/admin`. (T5)
4. **명령줄 주입**: `values`에 모르는 플래그·`operator`·`reason` 키를 넣거나 값이 `--`로 시작해도 다른 옵션으로 읽히지 않는다. (T7)
5. **돈 명령 확인 단계**: `stepUpCode` 없거나 재사용이면 실행되지 않고 돈이 움직이지 않는다. (T7)
6. **비밀값 누출**: 로그·감사·응답에 암호·코드·토큰이 없다. TOTP 비밀값은 설정 때 한 번만 응답에 나온다. (T3, T5)
7. **대화 열람 범위**: 신고·`HALTED`·`DISPUTED`가 없는 방은 웹에서 읽기·쓰기 403. (T8)
8. **운영에서 잘못 켜기**: `NODE_ENV=production` + `ADMIN_WEB_ENABLED=on`인데 IP 목록·TOTP 키가 비면 시작 거부. off면 `/admin`이 404. (T1, T9)

---

## 파일 구조

| 곳 | 새 파일 / 바뀌는 파일 | 책임 |
|---|---|---|
| `api/src/config/` | `env.ts`, `env.spec.ts` | `ADMIN_WEB_ENABLED`, `ADMIN_WEB_ALLOWED_IPS`, `ADMIN_TOTP_KEY` |
| `api/src/admin/` | `admin-ip.ts`, `operator-credentials.ts`, `cookies.ts`, `admin-roles.ts`(+`.spec.ts`) | 순수 함수: IP 목록, scrypt·TOTP, 쿠키 읽기, 역할 표 |
| `api/src/admin/` | `operators.repository.ts`, `admin-read.repository.ts` | Prisma 질의(여기서만) |
| `api/src/admin/` | `operator-auth.service.ts`, `admin-read.service.ts`, `admin-commands.service.ts`(+`.spec.ts`) | 로그인·설정·세션, 읽기, 명령 조립 |
| `api/src/admin/` | `admin-ip.guard.ts`, `admin-session.guard.ts`, `admin-auth.controller.ts`, `admin-read.controller.ts`, `admin-commands.controller.ts`, `dto/*`, `admin.module.ts` | HTTP |
| `api/src/ops/` | `commands/command-specs.ts`, `ops-args.ts`, `ops.runner.ts`, `ops.service.ts`, `ops.repository.ts` | `cliOnly`, `operatorId`, `post-note`, `operator-add/disable/reset` |
| `api/src/conversations/` | `system-lines.ts`, `message-notifier.ts` | `OPERATOR_NOTE` |
| `api/src/common/logging/` | `security-log.ts` | `ADMIN_LOGIN`, `ADMIN_LOGOUT`, `ADMIN_DENIED` |
| `api/src/` | `app.setup.ts`, `app.module.ts` | 정적 서빙, 모듈 등록 |
| `api/prisma/` | `schema.prisma`, `migrations/<ts>_admin_operators/migration.sql` | 새 테이블 |
| `api/admin-web/` | `index.html`, `login.html`, `setup.html`, `style.css`, `api.js`, `app.js`, `views/{todo,collaborations,collaboration,reports,conversation,audit}.js`, `command-form.js` | 웹 |
| `api/test/` | `admin-auth.e2e-spec.ts`, `admin-read.e2e-spec.ts`, `admin-commands.e2e-spec.ts`, `admin-notes.e2e-spec.ts` | e2e |
| `docs/launch/` | `admin-web.md` | 교수·PM용 사용 안내와 소유자의 켜는 절차 |

---

### Task 1: 서버 — 설정 키와 IP 허용 목록

**Files:**
- Modify: `api/src/config/env.ts`, `api/src/config/env.spec.ts`, `api/.env.example`
- Create: `api/src/admin/admin-ip.ts`, `api/src/admin/admin-ip.spec.ts`

**Interfaces:**
- `Env`: `ADMIN_WEB_ENABLED: 'on' | 'off'`(기본 `off`), `ADMIN_WEB_ALLOWED_IPS?: string`, `ADMIN_TOTP_KEY?: string`(32바이트 base64, 값이 있으면 형식 검사).
- 시작 검사: `NODE_ENV=production`이고 `ADMIN_WEB_ENABLED=on`이면 `ADMIN_WEB_ALLOWED_IPS`·`ADMIN_TOTP_KEY` 필수(설계 R6·R11).
- `admin-ip.ts`: `parseAllowedIps(raw: string | undefined): AllowedIps`(`'*'`→모두, 빈 값→개발에서만 모두, IP·CIDR 쉼표 목록→`net.BlockList`; 틀린 항목은 던진다), `isAllowed(list: AllowedIps, ip: string): boolean`(IPv4-mapped IPv6 `::ffff:1.2.3.4` 처리).

**Tests (영어 문장):**
- `it('defaults the admin web to off')`
- `it('refuses to start in production when the admin web is on without an IP list')`
- `it('refuses to start in production when the admin web is on without a TOTP key')`
- `it('rejects a TOTP key that is not 32 bytes of base64')`
- `it('allows every address only when the list is an explicit asterisk')`
- `it('matches IPv4 and IPv6 subnets')`
- `it('treats an IPv4-mapped IPv6 address as the IPv4 address')`
- `it('throws on a malformed entry')`

**완료 기준:** `yarn jest src/config src/admin/admin-ip` 통과 출력, 타입 검사·린트 통과, 검토 통과. `.env.example`에는 키 이름과 설명만(값 없음).

- [ ] **Step 1** 실패하는 시험 작성 → **Step 2** 구현 → **Step 3** 통과 출력 확인 → **Step 4** 커밋 `feat: 관리자 웹 설정 키와 IP 허용 목록을 더함`

### Task 2: DB — 운영자·세션 테이블과 감사 기록의 운영자 칸

**Files:**
- Modify: `api/prisma/schema.prisma`
- Create: `api/prisma/migrations/<ts>_admin_operators/migration.sql`, `api/src/admin/operators.repository.ts`, `api/test/db/operators.repository.db-spec.ts`(기존 `test/db` 형식을 따른다)

**Interfaces:**
- `enum OperatorRole { VIEWER OPERATOR ADMIN }` → `operator_role`.
- `model Operator`(설계 5.1 칸 그대로, `login`은 소문자 검사 제약 `CHECK (login = lower(login))`), `model OperatorSession`, `OpsAuditLog.operatorId String? @db.Uuid` + 관계.
- SQL: `ALTER TABLE operators ENABLE ROW LEVEL SECURITY; ALTER TABLE operator_sessions ENABLE ROW LEVEL SECURITY;` 정책 없음. `public.` 없음.
- `OperatorsRepository`: `findByLogin`, `findById`, `create`, `recordFailure(id, now)`(5회면 `locked_until = now + 15분`, 원자적으로), `clearFailures`, `setCredentials`, `setTotpStep(id, step)`(조건부 갱신: `totp_last_step < step`일 때만, 성공 여부 반환 — 재사용 방지의 동시성), `createSession`, `findSessionByHash`, `touchSession`, `revokeSession`, `revokeAllSessions(operatorId)`, `disable`.

**Tests:**
- `it('locks the account after five consecutive failures')`
- `it('accepts a TOTP step only once even when two logins race')`
- `it('revokes every session of a disabled operator')`
- `it('stores only the hash of a session token')`

**SQL 만들기:** `schema.prisma`를 고친 뒤 `yarn prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script`(shadow DB가 필요하면 조율 세션에 묻는다)로 초안을 얻거나 손으로 쓴다. RLS 두 줄과 `CHECK (login = lower(login))`는 손으로 더한다. `migrate dev`는 쓰지 않는다.

**완료 기준:** 조율 세션 허락 뒤 `yarn test:db` 통과 출력(테스트 스키마 적용은 `with-test-db.js`가 하는 `migrate deploy`). 개발 DB의 `migrate deploy`는 조율 세션이 한다. 허락 전에는 `yarn prisma generate`와 타입 검사까지. 검토 통과. 커밋 `feat: 운영자·운영자 세션 테이블과 감사 기록의 운영자 칸을 더함`

### Task 3: 서버 — 암호 해시·TOTP·쿠키 순수 함수

**Files:**
- Create: `api/src/admin/operator-credentials.ts`, `operator-credentials.spec.ts`, `api/src/admin/cookies.ts`, `cookies.spec.ts`

**Interfaces:**
- `hashPassword(plain): Promise<string>` — 형식 `scrypt$17$8$1$<salt b64>$<hash b64>`(N=2^17, r=8, p=1, maxmem 256MB). `verifyPassword(plain, stored): Promise<boolean>`(`timingSafeEqual`).
- `newTotpSecret(random = randomBytes): string`(20바이트 base32), `totpAt(secret, step): string`, `verifyTotp(secret, code, now: Date, lastStep: number | null): { ok: true; step: number } | { ok: false }` — 30초, 앞뒤 한 칸, `step <= lastStep`이면 거절.
- `newOpaqueToken(random = randomBytes): string`(32바이트 base64url), `sha256Hex(s)`.
- `readCookie(header: string | undefined, name: string): string | null`, `sessionCookie(token, { secure: boolean, maxAgeSec }): string`, `clearedSessionCookie(): string`.

**Tests:**
- `it('verifies the RFC 6238 SHA-1 test vectors')`(RFC 6238 부록 B의 59, 1111111109, 1111111111, 1234567890, 2000000000초 값을 6자리로)
- `it('accepts the previous and next time step but not two steps away')`
- `it('rejects a code whose step was already used')`
- `it('rejects a password hash in an unknown format without throwing')`
- `it('does not match a wrong password')`
- `it('reads a cookie among several and ignores malformed pairs')`
- `it('sets HttpOnly, Secure, SameSite=Strict and Path=/admin on the session cookie')`

**완료 기준:** `yarn jest src/admin/operator-credentials src/admin/cookies` 통과 출력, 검토 통과. 커밋 `feat: 운영자 암호 해시와 TOTP 검사를 Node 내장 기능으로 만듦`

### Task 4: 서버 — 운영 명령 틀 확장과 운영자 계정 CLI

**Files:**
- Modify: `api/src/ops/commands/command-specs.ts`, `api/src/ops/ops-args.ts`, `ops-args.spec.ts`, `api/src/ops/ops.runner.ts`, `api/src/ops/ops.service.ts`, `ops.service.spec.ts`, `api/src/ops/ops.repository.ts`, `api/src/ops/ops.module.ts`
- Create: `api/src/admin/operator-accounts.module.ts`, `operator-accounts.service.ts`(+spec). 운영자 계정 일은 `OperatorsRepository`(Task 2)를 쓰는 이 작은 모듈이 맡고 `OpsModule`이 import한다. Task 5의 `AdminModule`도 이 모듈을 import한다(`AdminModule` → `OpsModule` → `OperatorAccountsModule` 한 방향, 순환 없음).

**Interfaces:**
- `CommandSpec.cliOnly?: boolean`. 새 명령(배열 끝):
  - `operator-add` `--login text --name text --role text`(cliOnly) → 출력: 설정 코드 한 줄(24자, 24시간). 감사 기록 `detail`에 login·role만(코드 없음).
  - `operator-disable` `--login text`(cliOnly) → 계정 끄기 + 세션 모두 끝냄.
  - `operator-reset` `--login text`(cliOnly) → 암호·TOTP 지우고 새 설정 코드.
- `ParsedOpsCommand.operatorId?: string`(명령줄로는 받지 않는다 — 웹 서비스만 채운다). `OpsActor`에 `operatorId?` 추가, `writeAudit`이 `operator_id`로 저장.
- `--role`은 `VIEWER|OPERATOR|ADMIN` 외에는 `OpsError` 거절.

**Tests:**
- `it('prints a setup code once and stores only its hash')`
- `it('rejects an unknown role')`
- `it('rejects adding a login that already exists')`
- `it('disables an operator and ends their sessions')`
- `it('does not accept --operator-id from the command line')`
- `it('records operator_id in the audit log when the runner is given one')`
- `it('lists cli-only commands in usage but marks them as server-only')`

**완료 기준:** `yarn jest src/ops` 통과 출력(DB 닿는 시험은 허락 뒤 `yarn test:db`), 검토 통과. 커밋 `feat: 운영자 계정 명령과 감사 기록의 운영자 id를 운영 명령에 더함`

### Task 5: 서버 — 로그인·처음 설정·로그아웃과 운영자 가드

**Files:**
- Create: `api/src/admin/operator-auth.service.ts`(+spec), `admin-ip.guard.ts`, `admin-session.guard.ts`, `admin-auth.controller.ts`, `dto/{login.dto,setup-start.dto,setup-finish.dto,me.model}.ts`, `admin.module.ts`, `admin.module.spec.ts`
- Modify: `api/src/common/logging/security-log.ts`, `api/src/app.module.ts`
- Test: `api/test/admin-auth.e2e-spec.ts`

**Interfaces:**
- `POST /admin/api/session` `{ login, password, code }` → 204 + `Set-Cookie`. 실패는 모두 같은 401 "아이디, 암호, 인증 코드를 확인해 주세요." IP당 분당 10회(`@Throttle({ ip: { limit: 10, ttl: 60_000 } })`).
- `DELETE /admin/api/session` → 204 + 지운 쿠키, 서버 행 `revoked_at`.
- `GET /admin/api/me` → `{ login, displayName, role }`.
- `POST /admin/api/setup/start` `{ login, setupCode }` → `{ totpSecret, otpauthUri }`(이때 한 번만. 비밀값은 봉인해 저장하되 설정 완료 전까지는 확정하지 않는다). `POST /admin/api/setup/finish` `{ login, setupCode, password, code }` → 204(설정 코드 무효화, 로그인 세션은 만들지 않는다 — 다시 로그인).
- `AdminIpGuard`: 허용 목록 밖이면 `NotFoundException`(404) + `ADMIN_DENIED reason IP`.
- `AdminSessionGuard`: 쿠키 → 해시 → 세션(유휴 30분, 절대 8시간, `revoked_at`, 계정 `disabled_at`) → `req.operator = { id, login, role }`. `POST`·`DELETE`는 `X-Cora-Admin: 1`과 같은 출처 `Origin`을 요구(없으면 403 `ADMIN_DENIED reason CSRF`). 매 요청 `last_seen_at` 갱신.
- `AdminModule`: `ADMIN_WEB_ENABLED=off`면 컨트롤러를 등록하지 않는다(`AdminModule.register(env)` 같은 동적 모듈).
- 관리자 컨트롤러 전부(이 작업의 `admin-auth`, Task 6의 `admin-read`, Task 7의 `admin-commands`, Task 8의 `admin-conversations`)에 `@ApiExcludeController()`를 단다(설계 R16. 기존 예: `payments.webhook.controller.ts`). 앱의 생성 클라이언트(`app/packages/cora_api`)에 `/admin` 경로가 섞이지 않게 하고, 켜짐 여부로 생성물이 달라지는 것을 막는다. 이 계획은 `./scripts/gen-api.sh`를 돌리지 않는다.
- `Secure` 쿠키: 운영은 항상. `NODE_ENV=development`에서 `http://localhost` 사파리 문제 `[확인 필요]`가 확인되면 개발에서만 뺀다.

**Tests (e2e는 기존 `test/helpers`의 앱 만들기 방식을 따른다):**
- `it('logs in with password and TOTP and sets a strict HttpOnly cookie')`
- `it('answers the same 401 for an unknown login, a wrong password and a wrong code')`
- `it('locks the account after five failures and still answers 401')`
- `it('rejects a reused TOTP code')`
- `it('rejects a Supabase user token on admin routes')`
- `it('expires a session after thirty idle minutes and after eight hours')`
- `it('rejects a state-changing request without the admin header or with another origin')`
- `it('answers 404 for every admin path when the admin web is off')`
- `it('answers 404 to an address outside the allowed list')`
- `it('every public admin handler also has the operator guards')`(모듈 시험: 컨트롤러 메타데이터 훑기)
- `it('leaves every admin controller out of the OpenAPI document')`(`ADMIN_WEB_ENABLED=on`으로 앱을 만들고 `buildOpenApiDocument(app)`의 `paths`에 `/admin`으로 시작하는 경로가 없음을 확인. 모듈에 등록된 컨트롤러 전부를 훑어 `@ApiExcludeController()` 메타데이터가 없는 것이 있으면 실패 — 뒤 작업에서 컨트롤러가 늘어도 이 시험이 잡는다)
- `it('never writes the password, code, setup code or token to the logs')`(로거 가짜로 출력 훑기)
- `it('shows the TOTP secret only at setup start')`

**완료 기준:** 단위 시험 통과 출력, 허락 뒤 `yarn test:e2e test/admin-auth` 통과 출력, 검토 통과(Review Focus 1·3·6·8). 컨트롤러를 더하는 Task 6·7·8도 같은 데코레이터를 달고 이 시험이 계속 통과해야 한다. 커밋 `feat: 관리자 웹 로그인과 운영자 세션 가드를 만듦`

### Task 6: 서버 — 읽기 API (처리할 일·협업·신고·감사 기록)

**Files:**
- Create: `api/src/admin/admin-read.repository.ts`, `admin-read.service.ts`(+spec), `admin-read.controller.ts`, `dto/{todo.model,collaboration-row.model,collaboration-detail.model,report-row.model,audit-row.model,list-query.dto}.ts`
- Test: `api/test/admin-read.e2e-spec.ts`

**Interfaces (설계 4장 W3~W6·W8):** 납품 이의 묶음과 `confirm_due_at`은 (가) 계획 1의 `delivery_confirmations`를 읽으므로 그 계획이 끝난 뒤 실행한다. 먼저 실행하게 되면 이 둘은 빼고 (가) 뒤에 잇는다.
- `GET /admin/api/todo` → 묶음 일곱(멈춘 협업(납품 이의 제외), **납품 이의**(멈춤 사유 `DELIVERY_DISPUTED`), 미처리 신고, `DISPUTED` 정산, `UNCONFIRMED`+`CAPTURE` 정산, 실패·지급일 지난 지급, `PENDING`·`FAILED` 환급) 각각 `{ count, items(최대 20) }`.
- `GET /admin/api/collaborations?stage=&q=&cursor=` → 50개씩. 칸: `id, kind, stage, stageLabel, title(가게·캠페인 이름), escrowAmount, dueAt, updatedAt`. `dueAt`은 가게 오퍼 `submit_due_at` → 집계 중이면 `counting_ends_at` → 납품 확인 대기(단계 `COUNTING` + 확인 행 `PENDING`)이면 `confirm_due_at`. 납품 확인 대기이면 `stageLabel`에 "납품 확인 대기"를 덧붙인다(설계 4장 W4). `q`는 uuid 앞부분 일치만(다른 검색 없음).
- `GET /admin/api/collaborations/:id` → `{ row, haltedReason | null, showLines: string[], audit: AuditRow[], conversationId | null }`(`haltedReason`은 W5가 납품 이의 버튼을 그릴지 정하는 근거). `showLines`는 `OpsRunner.execute`(`show`, 읽기 전용)의 출력 그대로.
- `GET /admin/api/reports?resolved=false|true&cursor=` → `{ id, createdAt, targetKind, reason, collaborationId | null, detail | null }`. `detail`(신고자 글)은 OPERATOR 이상에게만, VIEWER에게는 null.
- `GET /admin/api/audit-logs?cursor=` → 최근부터 100개.
- 응답에 전화번호·이메일·계좌·주소를 넣지 않는다. 사람은 표시 이름과 id 앞 8자만.
- 모든 응답 `Cache-Control: no-store`.

**Tests:**
- `it('lists halted collaborations, open reports and failed payouts in the todo')`
- `it('lists a delivery dispute in its own todo group and not in the halted group')`
- `it('shows the confirm due time as the deadline of a voucher only collaboration waiting for delivery confirmation')`
- `it('pages collaborations by cursor and filters by stage')`
- `it('returns the show output lines for a collaboration')`
- `it('hides the reporter note from a viewer')`
- `it('never includes phone numbers, emails or account numbers')`(응답 JSON 훑기: 시드에 `010-0000-XXXX` 형식 가짜 번호를 넣고 없음을 확인)
- `it('answers 401 without a session')`

**완료 기준:** 허락 뒤 `yarn test:e2e test/admin-read` 통과 출력, 검토 통과. 커밋 `feat: 관리자 웹 읽기 API를 더함`

### Task 7: 서버 — 명령 실행 API와 확인 단계

**Files:**
- Create: `api/src/admin/admin-roles.ts`(+spec), `admin-commands.service.ts`(+spec), `admin-commands.controller.ts`, `dto/{run-command.dto,command-spec.model,command-result.model}.ts`
- Test: `api/test/admin-commands.e2e-spec.ts`

**Interfaces:**
- `admin-roles.ts`: `ROLE_COMMANDS: Record<OperatorRole, ReadonlySet<string>>`(설계 3.7 표 그대로 — 다른 묶음이 만드는 `resolve-delivery`는 `ADMIN`, `clear-creator-text`는 `OPERATOR`로 미리 올린다. 아직 명령이 없어도 표에는 둔다), `MONEY_COMMANDS`(설계 3.8의 일곱: 기존 여섯 + `resolve-delivery`), `canRun(role, name)`, `needsStepUp(name)`.
- `GET /admin/api/commands` → 이 운영자가 실행할 수 있는 명령만 `{ name, summary, readOnly, flags, needsStepUp }`(`cliOnly` 제외). 역할 표에는 있지만 `COMMAND_SPECS`에 아직 없는 명령은 목록에 나오지 않는다(웹이 버튼을 그리지 않는 근거).
- `POST /admin/api/commands/:name` `{ values, reason?, stepUpCode? }` → `{ exitCode, lines }`.
  - 순서: `cliOnly`·모르는 명령 404 → 역할 403 → `values` 키가 플래그 목록 밖이면 400 → 돈 명령이면 `stepUpCode`를 `verifyTotp` + `setTotpStep`으로 검사(실패 401 "인증 코드를 확인해 주세요." `[제안]`) → 명령줄 `[name, ...--flag=value, '--operator=web:<login>', '--reason=<reason>']` → `parseOpsArgs`(실패면 400과 그 메시지) → `OpsRunner.execute({ ...parsed, operatorId })`.
- 대상 ID 앞 8자 입력·지급액 두 번 입력은 웹(Task 10)의 확인 단계다. 서버는 `stepUpCode`로 강제한다.

**Tests:**
- `it('lets an admin force a refund with a fresh TOTP code and records the operator id')`(가짜 결제 어댑터, 장부·환급 행 확인)
- `it('refuses a money command without a step-up code and moves no money')`
- `it('refuses a money command with the code used to log in')`
- `it('forbids an operator from forcing a payout')`
- `it('lets only an admin resolve a delivery dispute and demands a step-up code for both decisions')`(명령이 있을 때. `confirm`·`reject` 모두 `stepUpCode` 없으면 거절)
- `it('lets an operator clear a creator text but forbids a viewer')`
- `it('does not list a role-table command that is not in the command specs yet')`
- `it('forbids a viewer from halting')`
- `it('hides cli-only commands from the list and answers 404 when called')`
- `it('ignores operator and reason keys inside values')` → 400
- `it('does not read a value starting with two dashes as another option')`
- `it('returns the rule message when the command is refused')`(이미 `REFUNDED`인 협업의 `force-refund`)

**완료 기준:** `yarn jest src/admin/admin-roles src/admin/admin-commands` 통과 출력, 허락 뒤 `yarn test:e2e test/admin-commands` 통과 출력, 검토 통과(Review Focus 2·4·5). 커밋 `feat: 관리자 웹에서 운영 명령을 역할과 확인 단계에 따라 실행함`

### Task 8: 서버 — 운영팀 메시지(`post-note`)와 대화 열람 조건

**Files:**
- Modify: `api/src/conversations/system-lines.ts`(+spec), `api/src/conversations/message-notifier.ts`(+spec), `api/src/ops/commands/command-specs.ts`, `api/src/ops/ops.service.ts`(+spec), `api/src/ops/ops.runner.ts`, `api/src/ops/ops.module.ts`(`ConversationsModule` import — 순환이면 멈추고 조율 세션에 묻는다)
- Create: `api/src/admin/admin-conversations.controller.ts`, `admin-read.repository.ts`에 `canMediate(conversationId)` 질의
- Test: `api/test/admin-notes.e2e-spec.ts`

**Interfaces:**
- `SystemCode`에 `'OPERATOR_NOTE'`(목록 끝), 값 `{ text }`, 문구 `Cora 운영팀: ${text}`.
- 운영 명령 `post-note` `--conversation uuid --text text`(CLI·웹 둘 다). 글 1~500자(코드 포인트), 제어 문자 거절(`text-validation.ts`), 방 `OPEN`이 아니면 `OpsError` "지금은 이 대화방에 메시지를 보낼 수 없어요."). `postSystem` 뒤 커밋되면 `publishCreated`. 감사 기록 `detail = { conversationId, length }`.
- 푸시: `message-notifier.ts`에서 `SYSTEM`이라도 `systemCode === 'OPERATOR_NOTE'`면 두 사람 모두에게 `MESSAGE` 알림("Cora 운영팀이 메시지를 보냈어요." `[제안]`), 방별 알림 끄기 무시(설계 Q4 — 소유자가 반대하면 이 한 줄만 바꾼다).
- 웹: `GET /admin/api/conversations/:id`(= `show-conversation`, OPERATOR 이상), `POST /admin/api/conversations/:id/notes` `{ text, reason }`(= `post-note`, OPERATOR 이상). 둘 다 `canMediate`(그 방·두 사람에 걸린 신고, 협업 `HALTED`, 정산 `DISPUTED` 중 하나)가 거짓이면 403 "신고나 분쟁이 있는 대화만 볼 수 있어요.". 내부는 Task 7의 명령 경로를 그대로 쓴다.
- (가)와의 계약(설계 6.3 K1~K6): 방→협업 연결이 바뀌면 `canMediate` 질의만 고친다.

**Tests:**
- `it('renders an operator note as Cora operations team for both sides')`
- `it('posts an operator note into an open room and records the audit')`
- `it('refuses an operator note in a closed or requested room')`
- `it('pushes an operator note to both members even when the room is muted')`
- `it('does not push other system lines')`(기존 동작 유지)
- `it('forbids reading a room without a report, halt or dispute')`
- `it('allows reading a room whose member was reported')`
- `it('forbids a viewer from reading conversations')`

**앱 확인(코드 변경 없음):** 개발 서버 + iPhone 15 Pro 시뮬레이터(A45ED678-1E3E-44DB-A804-C7D5EEE74127)에서 `yarn ops post-note`로 넣은 줄이 대화 화면에 "Cora 운영팀: …" 안내 줄로 보이는지 라이트·다크 둘 다 확인(가짜 전화번호 010-0000-XXXX 계정만).

**완료 기준:** 단위 시험 통과 출력, 허락 뒤 `yarn test:e2e test/admin-notes` 통과 출력, 시뮬레이터 확인, 검토 통과(Review Focus 7). 커밋 `feat: 운영팀 메시지 명령과 관리자 웹의 대화 열람 조건을 더함`

### Task 9: 웹 — 정적 서빙, 로그인·처음 설정, 공통 틀

**Files:**
- Modify: `api/src/app.setup.ts`(+ `test/admin-static.e2e-spec.ts`)
- Create: `api/admin-web/{index.html,login.html,setup.html,style.css,api.js,app.js}`

**내용:**
- `setupApp`: `ADMIN_WEB_ENABLED=on`일 때만 `/admin`에 `(app as NestExpressApplication).useStaticAssets(adminWebDir, { prefix: '/admin', index: 'index.html' })`(설계 R17. `express`를 직접 import하지 않는다. `fallthrough`는 기본값 그대로 두어 정적 파일이 없는 `/admin/api/*`가 Nest 라우터로 넘어간다). `/admin/api`는 Nest 라우터가 받는다(순서를 시험으로 고정). helmet CSP 기본값 그대로(인라인 스크립트·스타일 속성 없음).
- `api.js`: `fetch` 감싸기(`credentials: 'same-origin'`, `X-Cora-Admin: 1`, JSON), 401이면 `login.html`로.
- `login.html`/W1: 아이디·암호·인증 코드 칸, "로그인" 버튼, 오류 문구. `setup.html`/W2: 설정 코드 → TOTP 키 표시(복사 버튼, "인증 앱에 '설정 키 직접 입력'으로 넣어 주세요." `[제안]`) → 새 암호(12자 이상)·첫 코드.
- `index.html` + `app.js`: 위쪽 메뉴(처리할 일·협업·신고·감사 기록), 로그인한 사람 이름·역할, "로그아웃". 해시 라우팅(`#/todo`, `#/collaborations`, `#/collaborations/<id>`, `#/reports`, `#/conversations/<id>`, `#/audit`).
- `style.css`: `app/lib/core/theme`의 라이트·다크 색 토큰 값을 `:root` CSS 변수로 옮기고 `@media (prefers-color-scheme: dark)`로 바꾼다. 표·버튼·대화 상자 모양만.
- 모든 사용자 데이터는 `textContent`로만 넣는다(`innerHTML` 금지 — 대화 글·신고 글의 XSS 방지).

**Tests:**
- `it('serves the admin page with the default CSP when enabled')`
- `it('answers 404 for /admin when disabled')`
- `it('routes /admin/api to Nest before the static files')`
- 정적 검사: `grep -rn "innerHTML\|eval(\|on[a-z]*=\"" api/admin-web` 결과 0줄을 완료 보고에 붙인다.

**완료 기준:** 허락 뒤 e2e 통과 출력, 로컬 개발 서버 + Claude Browser 창에서 `http://localhost:3000/admin` 로그인·설정을 실제로 해 보고 라이트·다크(`prefers-color-scheme`) 화면 확인, 검토 통과. 커밋 `feat: 관리자 웹 로그인·처음 설정 화면과 정적 서빙을 더함`

### Task 10: 웹 — 처리할 일·협업 목록·협업 상세와 명령 폼

**Files:**
- Create: `api/admin-web/views/{todo,collaborations,collaboration,audit}.js`, `api/admin-web/command-form.js`, `api/admin-web/command-form.test.mjs`(`node --test`)

**내용(설계 4장 W3·W4·W5·W8, 3.8):**
- W3: 묶음 일곱(납품 이의 포함)의 건수와 목록, 줄을 누르면 W5.
- W4: 단계 필터, id 검색, "더 보기"(커서).
- W5: `show` 출력(`<pre>`), 감사 기록, 대화방 링크(OPERATOR 이상), 명령 버튼(`GET /admin/api/commands` 결과로만 그림). `haltedReason`이 `DELIVERY_DISPUTED`이고 목록에 `resolve-delivery`가 있으면 "납품 인정"·"납품 불인정·환급" 두 버튼(`--decision confirm|reject`, 돈 명령 확인 단계). 명령이 목록에 없으면 두 버튼을 그리지 않는다.
- `command-form.js`: 플래그 목록으로 칸을 만들고(협업 id는 미리 채움), 이유 칸(5~500자). 돈 명령(`needsStepUp`)은 (1) 같은 화면의 `show` 출력을 위에 다시 보여 주고 (2) 협업 id 앞 8자 입력, `force-payout`은 지급액 두 번 입력이 맞아야 실행 버튼이 켜지며 (3) 인증 코드 칸. 대화 상자 문구는 설계 3.8 `[제안]` 그대로. 요청 중 버튼 끔. 결과 줄과 경고 줄을 보여 주고 W5를 새로 읽는다.

**시험(웹 정적 로직):** `command-form.js`·`views/collaboration.js`의 버튼 결정 함수를 순수 함수로 빼 `node --test`(Node 내장, 새 패키지 없음)로 확인한다. `it('draws the delivery dispute buttons only when the reason is DELIVERY_DISPUTED and the command is listed')`, `it('draws no resolve-delivery button when the command list does not include it')`.

**완료 기준:** 로컬 개발 서버(가짜 어댑터)에서 시드 협업으로 `halt` → `resume`, ADMIN 계정으로 `force-refund`를 웹에서 끝까지 실행해 보고 결과 줄·감사 기록(`web:<login>`, `operator_id`)을 확인. VIEWER 계정에는 버튼이 없고, OPERATOR 계정에는 돈 명령 버튼이 없는지 확인. 라이트·다크. 검토 통과. 커밋 `feat: 관리자 웹 처리할 일·협업 화면과 명령 폼을 더함`

### Task 11: 웹 — 신고 목록과 대화 보기·운영팀 메시지

**Files:**
- Create: `api/admin-web/views/{reports,conversation}.js`

**내용(W6·W7, 설계 6.2):**
- W6: 미처리/처리됨 탭, 줄의 협업 링크, "처리 완료"(`resolve-report`, 이유 입력).
- W7: 메시지 목록(누가 썼는지는 "의뢰자"·"크리에이터"·"안내"로만 `[제안]`), "더 보기"(최대 200), 운영팀 메시지 칸(1~500자, 이유 칸, "보내기"). 보낸 뒤 목록을 새로 읽는다. 403이면 설계 문구를 보여 준다.

**완료 기준:** 로컬에서 가짜 신고로 멈춘 협업의 방을 열어 운영팀 메시지를 보내고, 같은 방을 iPhone 15 Pro 시뮬레이터 앱에서 열어 "Cora 운영팀: …"이 보이는지 확인(라이트·다크). 신고 없는 방은 403 문구. 검토 통과. 커밋 `feat: 관리자 웹 신고 목록과 운영팀 메시지 화면을 더함`

### Task 12: 문서 — 사용 안내와 출시 점검 메모, 보안 점검

**Files:**
- Create: `docs/launch/admin-web.md`
- Modify: 없음(9번 계획 파일은 고치지 않는다. 출시 점검에 더할 줄은 이 문서 끝 "9번 계획에 넘길 것"에 적는다)

**내용:**
- 교수·PM용: 처음 설정(설정 코드 받기 → 인증 앱 → 암호), 로그인, 처리할 일 보는 법, 명령별 한 줄 설명(`COMMAND_SPECS`의 `summary`와 같은 말), 돈 명령의 확인 단계, 운영팀 메시지 쓰는 법과 "누가 썼는지는 드러나지 않지만 감사 기록에 남는다".
- 소유자용: `ADMIN_WEB_ENABLED`·`ADMIN_WEB_ALLOWED_IPS`·`ADMIN_TOTP_KEY` 넣는 법, `yarn ops operator-add/disable/reset`, 계정을 잃어버렸을 때(`operator-reset`), TOTP 키를 바꿀 때 모든 운영자 재설정이 필요하다는 것.
- 9번 계획에 넘길 것: Dockerfile이 `api/admin-web/`를 복사하는지, 스테이징에서 `TRUST_PROXY_HOPS`가 맞아 IP 허용 목록이 실제 IP로 동작하는지, 출시 점검에 "관리자 웹 IP 목록·TOTP 키·운영자 계정 준비".
- 보안 점검: 설계 3.11 표를 실제 시험 이름·출력에 대어 체크하고 결과를 progress에 남긴다. `/security-review` 스킬이 있으면 이 계획의 변경 범위에 돌려 지적을 처리한다.

**완료 기준:** 문서 검토 통과, 전체 `yarn jest` 통과 출력, 허락 뒤 `yarn test:e2e` 전체 통과 출력. 커밋 `docs: 관리자 웹 사용 안내와 켜는 절차를 더함`

---

## 계획을 마칠 때

- `.superpowers/sdd/2026-11-25-meeting-1123-admin-web/progress.md`에 작업별 커밋·시험 출력·검토 결과를 남긴다.
- push는 소유자 확인 뒤 한 번.
- 소유자에게 남길 질문: 설계 10장 Q1~Q5(역할 배분, IP 목록, 켜는 시점, 알림 끄기 무시, TOTP 필수).
