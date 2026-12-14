# 출시 게이트 점검표

- 상태: **저장소에서 확인할 수 있는 것만 채웠다. 운영 환경이 아직 없어 "운영에서 하나씩 실행"(계획 Task 26 Step 2)은 하지 못했다(조율 세션 R25).** 운영·스테이징·소유자 계정·법률 결과가 필요한 칸은 `대기`로 남겼다.
- 근거: 실제 연동 계획 `docs/superpowers/plans/2026-11-11-integrations-launch.md` Task 26. 작성일 2026-12-06, 기준 커밋 `7a475df`.
- 읽는 법
  - 결과 `확인`: 저장소에서 파일·시험 이름·스크립트가 있는 것을 확인했다. **운영에서 돌려 본 것이 아니다.** 시험이 "있다"는 것이지 이번에 다시 돌려 통과시켰다는 뜻이 아니다(이번에 돌린 명령은 `yarn lint:check` 하나, 11번 아래 "이번에 돌린 명령").
  - 결과 `대기`: 무엇이 있어야 하는지 적었다. 해당 환경이 생기거나 소유자가 답하면 채운다.
  - 결과 `없음`: 점검표가 가리키는 것이 저장소에 없다. 틈이다.
  - 결과 `해당 없음`: 8번 계획(목록·연락)이 저장소에 없다(R19).
- "확인한 사람과 날짜"는 저장소 확인을 한 칸에만 적었다. 운영 확인이 끝난 칸은 하나도 없다.
- 값(비밀·주소)은 이 문서에 적지 않는다. 키 이름만 적는다.

## 1. 계획 Task 26의 12개 항목

| # | 항목 | 확인 방법 | 결과 | 확인한 사람과 날짜 |
|---|---|---|---|---|
| 1 | 운영 서버가 운영 비밀값으로 시작함 = 모든 `_ADAPTER`가 가짜가 아님 | 운영 환경변수로 서버를 띄워 시작되는지 본다. **운영 환경변수에 `DEPLOY_ENV=production`이 있고 `ALLOW_FAKE_ADAPTERS`가 없거나 비어 있는지 눈으로 확인한다**(스테이징 설정을 복사해 오지 않았는지. 값이 있으면 서버가 시작을 거부하지만 설정 실수를 먼저 잡는다. 운영 배포 워크플로도 `DEPLOY_ENV=production`을 덮어쓰고 `ALLOW_FAKE_ADAPTERS`를 지운다). 코드 쪽 방어는 `assertNoFakesInProduction`(이름이 `_ADAPTER`로 끝나는 키를 모두 검사) | **코드 방어: 확인.** `api/src/core/integrations/assert-no-fakes.ts`와 시험(`assert-no-fakes.spec.ts`: `throws in production when any adapter is fake`, `scans any key ending in _ADAPTER so future adapters are covered`, `refuses to start in production when ALLOW_FAKE_ADAPTERS is set`, `allows only the listed fake adapters on staging`, `refuses to start when NODE_ENV is production and DEPLOY_ENV is missing`). 개발 기본값이 채워진 키도 Env에 남는다(`env.ts` `DEV_DEFAULT_ADAPTER_KEYS`, 시험 `keeps the defaulted dev adapters on the Env object so they stay checked`). 8번 `adapterKeysToCheck`는 **없음** — 8번 계획이 저장소에 없고 `*_ADAPTER` 전체 검사가 대신한다. `DIRECTORY_ENABLED`는 해당 없음. **운영에서 시작: 대기** — 아래 **틈**이 먼저 닫혀야 한다. | 구현 에이전트(저장소 확인), 2026-12-06 |
| 1-틈 | 실제 어댑터가 없는 키 | `api/src/core/integrations/integrations.module.ts`에서 `real`이 "아직 구현되지 않았어요"로 끝나는 곳을 센다 | **운영: 없음(막힘). 스테이징: 결정됨(소유자 12/6, R26) — `DEPLOY_ENV=staging`과 `ALLOW_FAKE_ADAPTERS`로 뜬다.** `real` 어댑터가 없는 키: `PAYMENT_ADAPTER`, `PAYOUT_ADAPTER`, `VIEW_COUNT_ADAPTER`, `INSTAGRAM_ADAPTER`, `SMS_ADAPTER`(벤더 어댑터 대기), `PLATFORM_METRICS_ADAPTER`, `SNS_CONNECT_ADAPTER`(연결·콜백), `POST_PLACE_REF_ADAPTER`. 운영(`DEPLOY_ENV=production`)에서 이 키들이 `fake`이면 시작을 거부하고, `real`이면 "아직 없어요"로 거부한다. **지금 운영 서버는 어느 값으로도 뜰 수 없다.** 스테이징은 이 키들을 `fake`로 두고 `ALLOW_FAKE_ADAPTERS`에 적으면 뜬다(목록 밖의 `fake`는 여전히 거부, 운영에서 이 변수에 값이 있으면 시작 거부). 그래서 스테이징 배포·종료·요청 IP 확인(`deploy.md` 9장 Step 3~5)은 시작할 수 있다. 단 `SMS_ADAPTER=fake`면 문자가 나가지 않아 전화번호 로그인 시험이, `PAYMENT_ADAPTER=fake`면 운영 모드라 가짜 결제 승인 경로(`/dev/fake-payments/*`)가 없어 결제 시험이 막힌다. `CONTENT_DRAFT_ADAPTER`는 AI 제작 폐기(2026-12-03)에 맞춰 키를 없앴고, AI 초안 기능 자체(서버 포트·`/stores/me/content-drafts`, 앱의 초안 화면과 하단 메뉴 `AI 글`)를 2026-12-06에 지웠다. 보관함 재협업 인사 글은 포트 없이 서버의 고정 문안으로 남았다(DB 테이블 `store_content_drafts`는 소유자 확인 항목으로 남아 있다). 실제 어댑터가 있는 키: `PUSH`(FCM), `STORE_LINK`, `OPERATOR_ALERT`(Resend), `PLACE_SEARCH`, `BLOG_FEED`, `AUTH_ADMIN`. 운영에 필요한 것: 결제·지급 계약(19·20), 조회수·인스타그램(21·22), SMS 업체(11), SNS 지표·연결과 게시글 장소 읽기의 `real` 구현 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 2a | 운영 Supabase 인증 설정 | `CHECK_EXPECT=prod yarn check:auth-settings` | **스크립트: 확인**(`api/scripts/check-auth-settings.ts`, 규칙 `auth-settings-rules.ts`와 시험 `auth-settings-rules.spec.ts`, 절차 `docs/launch/supabase-projects.md`). **운영 실행: 대기** — 운영 Supabase 프로젝트가 없다(소유자 준비). 개발 프로젝트 실행도 조율 세션 몫으로 대기 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 2b | 운영 RLS | 읽기 전용 연결로 `yarn check:rls` | **스크립트: 확인**(`api/scripts/check-rls.js`, 질의 `rls-queries.js`, `package.json`의 `check:rls`). 개발 DB 대상은 이번에 돌리지 않았다(`.env`를 읽는 스크립트라 금지). **운영 실행: 대기** — 운영 프로젝트, 읽기 전용 역할(`supabase-projects.md`의 SQL), 이 역할로 질의가 되는지 [확인 필요] | 구현 에이전트(저장소 확인), 2026-12-06 |
| 2c | 앱 번들에 서비스 역할 키가 없음 | 운영 빌드 산출물에 `strings`로 키 이름·값 모양 검색 | **대기** — 운영 빌드가 없다. 서비스 키는 앱 설정에 필드가 없다(`app/config/dev.example.json`에 `SUPABASE_ANON_KEY`만). 번들 검사 명령은 `check-release-binary.sh`에 들어 있지 않다 → 운영 빌드 때 `strings`로 서비스 키 앞부분 패턴을 찾는 줄을 따로 돌려야 한다 | |
| 3a | 운영 빌드에 가짜 인증·모션 갤러리·가짜 결제창·가짜 인스타그램 화면이 없음 | `scripts/check-release-binary.sh <바이너리>` | **스크립트: 확인**(`scripts/check-release-binary.sh`, 찾는 이름 `FakeSignInAdapter`, `FakeCheckoutPage`, `FakeInstagramConnectPage`, `MotionGalleryPage`, `cora-dev-only`, `cora-dev://`; 커밋 `eadde15`, `0246047`). 이번에 빌드하지 않아 **운영 바이너리 실행: 대기** (진행 기록에는 Task 4 때 iOS 릴리스 빌드 exit 0, dev 빌드 exit 1로 남아 있음) | 구현 에이전트(저장소 확인), 2026-12-06 |
| 3b | `assertProductionConfig` | 앱 시작 때 운영 설정 검사 | **확인.** `app/lib/core/config/app_config.dart`(`assertProductionConfig`, `assertAuthAdapterStartable`), `app/lib/main.dart`가 시작 때 호출. 시험 `app/test/core/config/app_config_test.dart`: `refuses a prod config with an http api url`, `refuses to start a production build without LEGAL_URL`, `refuses to start a production build without OPERATOR_EMAIL`, `refuses to start a prod build with the fake sign-in`. 운영 빌드로 실행: 대기 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 4 | Wiki Security baseline "Security definition of done" 9줄마다 근거 | 아래 2장 표 | 아래 2장. 9줄 중 확인 3줄(4-2·4-3·4-4), 일부 확인 2줄(4-5·4-6), 없음 2줄(4-1·4-9), 대기 1줄(4-7), 통과 아님 1줄(4-8) | 구현 에이전트(저장소 확인), 2026-12-06 |
| 5 | 신고 → 운영자 메일 → 운영 명령으로 숨김·해제(공통 모델 19장) | 스테이징에서 신고 → 메일 수신 → `yarn ops` 명령으로 숨김·해제 | **코드·시험: 확인.** 신고 시 메일 1건: `api/test/safety.e2e-spec.ts` `stores a report and emails the operator once`, `does not fail the report when the operator mail cannot be sent`. 숨김: 신고로 숨겨진 대표 게시물을 `unhide-content`로 해제(`api/test/ops.e2e-spec.ts` `unhides a post and resolves its open reports with an audit row`), 명령 `unhide-content`·`delete-content`·`resolve-content-reports`(`api/src/admin/ops/commands/command-specs.ts`). 알림 본문에 해제 명령 안내(`sanitize-alert-body.spec.ts`). 이번에 e2e를 돌리지 않았다. **실제 메일 수신: 대기** — Resend 계정·도메인(SPF/DKIM)·`RESEND_API_KEY`·`OPERATOR_ALERT_FROM`·`OPERATOR_EMAIL`, 스테이징 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 6 | 8번 법적 확인 4개 결과와 `DIRECTORY_ENABLED` 결정(기본 `false`) | — | **해당 없음 — 8번 계획이 저장소에 없음(R19).** `DIRECTORY_ENABLED`도 코드에 없다 | |
| 7 | 6번 `drafts`의 300MB와 운영 Storage 전역 한도 | 운영 Supabase 대시보드에서 전역 업로드 한도 300MB 이상, `yarn setup:supabase` 결과의 경고 없음 | **코드: 확인.** `api/scripts/setup-supabase.ts`가 `drafts` 버킷을 만들고 전역 한도가 작으면 경고하며(`ensureDraftsBucket`, `api/src/core/integrations/storage/ensure-drafts-bucket.ts`), 서버가 300MB를 따로 검사한다. 한도 절차는 `docs/launch/supabase-projects.md` 4번. **운영 한도: 대기**(운영 프로젝트 없음). `setup:supabase`는 개발 프로젝트에서만 돌므로 스테이징·운영에는 결정 (가)의 `yarn setup:supabase:deploy --env <staging|production> --project-ref <ref>`를 쓴다(코드·시험 완료, 실행은 프로젝트 생성 뒤 매번 소유자 확인, `docs/launch/supabase-projects.md` 3장 2번). 참고: 사용자가 `drafts`에 올릴 길이 지금 없다(R13 확인) — AI 제작 폐기와 맞물려 이 버킷이 출시에 필요한지 소유자 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 8 | 1번 최종 검토에서 미룬 것 전부 닫힘 | 아래 3장 표 | 아래 3장. Apple 4.8 판단 1건 대기, 나머지는 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 9 | 법률 확인 결과: 대금 보관, 지급 세금, 전자 계약(5번), 목록·연락(8번), 사업자 정보 표시와 통신판매업 신고, 보관 기간, 약관·처리방침 | 변호사·세무 확인 결과를 받아 항목별로 적는다 | **대기: 법률 확인 결과 전부(소유자).** 8번 목록·연락은 해당 없음(R19). 저장소의 관련 자리: `REQUIRE_AGE_14` 기본 true(R11, 법률 확인 전), 약관·처리방침 버전 `TERMS_VERSION`·`PRIVACY_VERSION`, 탈퇴 법정 보관 기간(Task 25 소유자 확인 목록) | |
| 10 | 사업자 정보 표시가 의무면 계정·설정 계획의 화면(E4 또는 E8)에 들어갔는지. 운영 빌드의 `LEGAL_URL`·`OPERATOR_EMAIL` | 법률 결과 → 화면 확인 → 운영 빌드 값 | **앱 검사: 확인**(3b의 `assertProductionConfig`가 둘 다 없으면 운영 빌드 시작을 거부, 화면 쪽은 `app/lib/features/help/presentation/legal_links.dart`). **사업자 정보 표시 의무 여부: 대기**(9번 결과). **운영 빌드 값: 대기**(도메인·문서 주소 소유자 준비) | 구현 에이전트(저장소 확인), 2026-12-06 |
| 11 | 운영 `MIN_APP_VERSION`, `OPERATOR_EMAIL`, `TERMS_VERSION`·`PRIVACY_VERSION` 값 | 운영 설정 값 확인 | `MIN_APP_VERSION`: **구현함(P2-6)** — 선택 값(비면 강제 업데이트 없음, `x.y.z`만 받고 틀리면 서버가 시작 거부), `GET /config`의 `minAppVersion`·`storeUrls`로 앱에 전달, 낮은 앱은 `업데이트가 필요해요` 화면만 본다. 값(출시 때 최소 버전)과 스토어 주소(`APP_STORE_URL`·`PLAY_STORE_URL`, 스토어에 올린 뒤)는 소유자 결정·대기. `OPERATOR_EMAIL`: **서버는 운영에서 비면 시작 거부**(`env.ts`의 `ValidateIf` 운영 조건), 값은 대기. `TERMS_VERSION`·`PRIVACY_VERSION`: **운영에서 필수**(개발만 기본값 `dev-1`, `env.ts`), 이름·값은 대기(소유자 준비) | 구현 에이전트(저장소 확인), 2026-12-06 |
| 12 | 백업 복구 기록(Task 9), 테스트 오류 하나가 개인정보 없이 오류 추적에 도착 | 복구 연습 후 `docs/launch/backup-restore.md` 기록표, 스테이징에서 일부러 낸 오류가 Sentry에 도착 | **복구 기록: 대기**(기록표가 전부 `(대기)`, Supabase Pro·스테이징 프로젝트 필요). **오류 추적 도착: 대기** — Sentry SDK(`@sentry/nestjs`, `sentry_flutter`)가 아직 설치되지 않아 `SENTRY_DSN`을 채워도 아무것도 보내지 않는다. 개인정보 거르기 함수는 있다: `api/src/core/common/observability/error-reporter.ts`(`scrubEvent`, `error-reporter.spec.ts`), 앱 `app/lib/core/observability/error_reporter.dart`(`scrubBreadcrumb`). 커밋 `9b6a8af`, `7a475df`. 가동 확인(`/health` 감시)도 대기 | 구현 에이전트(저장소 확인), 2026-12-06 |

### 이번에 돌린 명령

- `cd api && yarn lint:check` → 오류 0으로 끝(`Done`). 그 밖의 시험·e2e·DB·스크립트는 돌리지 않았다(`.env`를 읽거나 원격 DB를 쓰는 것을 피함).

## 2. 4번 상세 — Security definition of done 9줄

출처: Vince_Wiki `wiki/patterns/security-baseline.md`(2026-12-06에 읽음). 줄 문구는 위키 그대로가 아니라 줄이고 풀어 적었다.

| # | 줄 | 근거(저장소) | 결과 | 확인한 사람과 날짜 |
|---|---|---|---|---|
| 4-1 | 자산·공격자·신뢰 경계·악용 시나리오 식별 | 기능 설계 문서들에 있는지 줄마다 확인하지 않았다. 보안 묶음 보고(`.superpowers/sdd/2026-11-11-integrations-launch-security/`)와 탈퇴·결제 시험이 일부를 다룬다. 통합 위협 모델 문서는 찾지 못했다 | **없음 — 한 곳에 모은 위협 모델 문서.** 필요하면 소유자와 만들지 정한다 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 4-2 | 인증과 object-level 권한 시험 | 대부분의 e2e가 `rejects requests with no token`류와 남의 자원 404를 본다(예: `api/test/safety.e2e-spec.ts` `answers 404 for rooms and users that are not mine`, `api/test/uploads.e2e-spec.ts` `rejects a request with no token`). 익명 토큰 거부 `api/src/core/auth/supabase-token-verifier.spec.ts` `rejects an anonymous token with the ANONYMOUS reason`. 탈퇴 사용자 거부 `account-deletion.e2e-spec.ts` `rejects the token of a deleted user immediately` | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 4-3 | 서버측 검증과 요청 크기 제한 | `api/src/app.setup.ts` `ValidationPipe`(`whitelist`, `forbidNonWhitelisted`), 시험 `api/test/errors.e2e-spec.ts` `returns VALIDATION_FAILED with per-field details`, `api/test/hardening.e2e-spec.ts` `answers 413 for a json body over 100kb`, `answers 415 for a text/plain body on a json route` | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 4-4 | 오류가 내부 정보를 노출하지 않고 request ID를 준다 | `api/src/core/common/errors/all-exceptions.filter.ts`, 시험 `hides internal error messages`(errors.e2e), `puts the same request id in the error body and the response header`(`api/test/request-id.e2e-spec.ts`) | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 4-5 | 로그에 token·password·cookie·secret·불필요한 PII 없음 | `api/src/core/common/logging/security-log.ts`(`strips CR and LF`, `caps very long values`), `logs AUTH_FAILED with a reason category and never the token`(request-id.e2e), 오류 보고 거르기 `error-reporter.spec.ts`, 알림 본문 거르기 `sanitize-alert-body.spec.ts`. 전화번호 변형(`010 - 1234 - 5678`·`(010) 1234-5678`·`+82 10 …`)은 공용 함수 `api/src/core/common/phone-mask.ts`가 알림 본문과 Sentry 양쪽에서 가린다(시험 `phone-mask.spec.ts`, `sanitize-alert-body.spec.ts`, `error-reporter.spec.ts`; P2-12). 남은 틈: 가짜 푸시 어댑터가 제목을 로그에 남김(가짜는 운영에서 거부됨), `order-010-…`처럼 영문 단어 바로 뒤 하이픈에 붙은 번호는 안 가려짐 | 일부 확인 — 전화번호 변형은 닫힘, 가짜 푸시 제목 로그만 남음(운영 영향 없음) | 구현 에이전트(저장소 확인), 2026-12-06 |
| 4-6 | 중요한 변경과 보안 실패가 감사 로그에 남음 | 운영 명령 감사 `OpsAuditLog`(`api/prisma/schema.prisma`, 시험 `ops.e2e-spec.ts` `records the decision in the audit log and the ledger only once when run twice`), 보안 로그 `AUTH_FAILED`·`FORBIDDEN`·`ROLE_CHANGED`(`request-id.e2e-spec.ts`). 429 보안 로그 `RATE_LIMITED`(P2-12): 요청 수 제한이 걸리면 경로 틀과 제한 이름(ip|user)만 남기고 사용자 ID·IP 원문은 싣지 않으며, 같은 키는 한 분에 한 줄·한 가드 한 분에 60줄까지(`rate-limit.spec.ts`, `hardening.e2e-spec.ts` `writes one RATE_LIMITED security log…`). 결제 로그 ref는 최종 검토의 후속 항목으로 남음 | 일부 확인 — 429 보안 로그는 닫힘, 결제 로그 ref 등 후속 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 4-7 | 삭제·복원·보존·영구삭제 정책 정의 | 탈퇴는 소프트 삭제 + 참여자 정리(`api/test/account-deletion.e2e-spec.ts`), 문서 `.superpowers/sdd/2026-11-11-integrations-launch/task-25-report.md`. 법정 보관 기간과 영구 삭제 시점은 확정되지 않음 | **대기: 보관 기간·영구삭제 정책(법률 확인, 소유자)** | |
| 4-8 | dependency·secret·배포 설정 검사 통과 | CI `supply-chain` 작업(`.github/workflows/ci.yml`: `yarn audit`와 gitleaks, 설명 `docs/launch/ci.md`). 배포 검사: `scripts/check-image.sh`, `api/scripts/smoke.ts`. **지금은 빨강이다**(높음 8건) | **통과 아님** — 아래 4장 "supply-chain" 참고. CI가 아직 한 번도 돌지 않았다(push·GitHub 비밀값 대기) | 구현 에이전트(저장소 확인), 2026-12-06 |
| 4-9 | 고위험 기능을 OWASP ASVS 5.0.0 관련 요구사항으로 검토 | ASVS를 이름으로 언급한 설계·계획 문서는 있으나(예: 관리자 웹 설계 2026-11-25는 위키 기준을 요약) 요구사항 번호별 검토 기록은 찾지 못했다 | **없음 — ASVS 항목별 검토 기록.** 대상은 인증·결제·지급·업로드·탈퇴. 소유자와 범위를 정한다 | 구현 에이전트(저장소 확인), 2026-12-06 |

## 3. 8번 상세 — 1번 최종 검토에서 미룬 것

| 항목 | 근거 | 결과 | 확인한 사람과 날짜 |
|---|---|---|---|
| 요청 ID | `api/src/core/common/request-context/request-id.middleware.ts`, `api/test/request-id.e2e-spec.ts` `echoes a valid incoming X-Request-Id and generates one otherwise` | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 보안 로그 | `api/src/core/common/logging/security-log.ts`와 spec | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 보안 헤더 | `api/test/hardening.e2e-spec.ts` `sends helmet headers and no x-powered-by` | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 요청 수 제한 | `hardening.e2e-spec.ts` `limits signed-in users by user id, not by shared ip`, `limits an ip even when the tokens are invalid` | 확인. `TRUST_PROXY_HOPS` 실측은 스테이징에서(`docs/launch/deploy.md` 8장) 대기 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 본문 제한 | `hardening.e2e-spec.ts` `answers 413 for a json body over 100kb` | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 종료 처리 | `api/src/main.ts`가 SIGTERM·SIGINT를 직접 처리(`SHUTDOWN_TIMEOUT_MS` 10초 상한, 정상 종료 코드 0). `enableShutdownHooks`는 닫은 뒤 신호를 다시 보내 종료 코드가 143이 되어 쓰지 않는다. 작업자 닫기 순서(Task 2 R8). 종료 상한 10초 < 돈 호출 30초는 최종 검토 후속 | 확인(코드). 종료 시험 이름은 찾지 않았다 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 익명 토큰 거부 | `supabase-token-verifier.spec.ts` `rejects an anonymous token with the ANONYMOUS reason, and accepts is_anonymous false` | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| Node LTS | 저장소 루트 `.nvmrc`=26, `api/package.json` `engines.node` `>=26 <27`, `api/Dockerfile`의 `node:26-slim` 고정 | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| Swagger 차단 | `hardening.e2e-spec.ts` `serves no swagger routes in production` | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 키체인 정리 | `app/lib/features/auth/data/first_run_marker.dart`, 시험 `first_run_marker_test.dart`; 접근 등급 `first_unlock_this_device`(`secure_key_value_store.dart`) | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 오류 화면 로그아웃 | Task 3 `CoraErrorView` 보조 단추(진행 기록: 소유자가 문구 `로그아웃` 승인 2026-11-15). 위젯 시험 이름은 이번에 찾지 못했다 | 확인(진행 기록). 시험 이름 확인은 열림 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 토큰 갱신 | `app/lib/core/network/api_client_provider.dart`의 `validAccessToken`, `api_client_provider_test.dart` `signs out when the API answers 401`, `signs out once when several requests get 401 together` | 확인. 갱신 실패 백오프 최대 30초는 후속(Task 3 M4) | 구현 에이전트(저장소 확인), 2026-12-06 |
| https 검사 | `assertProductionConfig`(3b), 시험 `refuses a prod config with an http api url`. 서버: `loadEnv`가 `DEPLOY_ENV`(스테이징·운영)가 있으면 `SUPABASE_URL`이 `https://`가 아닐 때 시작을 거부하고 값은 메시지에 되풀이하지 않는다(시험 `env.spec.ts` `SUPABASE_URL scheme in deployed environments`, P2-12). DEPLOY_ENV가 없는 개발·시험은 그대로 | 확인(앱·서버 모두) | 구현 에이전트(저장소 확인), 2026-12-06 |
| 가짜 인증 제외 | `main.dart`의 상수 조건 + `scripts/check-release-binary.sh`(3a) | 코드 확인, 바이너리 실행은 대기 | 구현 에이전트(저장소 확인), 2026-12-06 |
| `dataExtractionRules` | `app/android/app/src/main/AndroidManifest.xml`(`android:dataExtractionRules`, `allowBackup="false"`), `res/xml/data_extraction_rules.xml` | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 앱 이름 | Android `android:label="Cora"`, iOS `CFBundleDisplayName`·`CFBundleName` = `Cora` | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| `cupertino_icons` | `app/pubspec.yaml`에 없음(grep 결과 0건) | 확인 | 구현 에이전트(저장소 확인), 2026-12-06 |
| 인증번호 만료(Task 11) | `app/lib/features/auth/data/supabase_sign_in_adapter.dart`, 시험 `supabase_sign_in_adapter_test.dart` `maps an expired or wrong code to invalidCode`. 만료 안내 문구는 소유자 확인 목록. 실제 OTP 수명·틀린 인증번호 code는 [확인 필요](스테이징) | 코드 확인, 실제 서비스 확인은 대기 | 구현 에이전트(저장소 확인), 2026-12-06 |
| `deletedAt` 처리(Task 25) | `api/src/core/auth/deleted-user.gate.ts`와 spec, `account-deletion.e2e-spec.ts` `rejects the token of a deleted user immediately`, `tells the realtime layer to drop the sockets of a deleted user` | 확인. 다른 프로세스의 소켓 끊기는 Socket.IO Redis 어댑터에 의존(최종 검토 확인 항목) | 구현 에이전트(저장소 확인), 2026-12-06 |
| Apple 4.8 판단(소유자 결정 5) | 카카오·네이버 등 소셜 로그인을 넣으면 Apple 로그인 필요 여부 판단. Task 14(Apple 로그인)는 캔버스 E1 Apple 버튼을 소유자가 먼저 고쳐야 시작 | **대기: 소유자(캔버스 E1)와 Task 14**, 심사 전에 결정 | |

## 4. 출시 전 추가 확인(진행 기록에서)

`.superpowers/sdd/2026-11-11-integrations-launch/progress.md`의 "대기"·"minor (deferred)"·"Ruling"에서 출시 전에 봐야 할 것을 모았다. 위 1~3장과 겹치는 것은 짧게 적었다.

| 항목 | 확인 방법·할 일 | 결과 | 확인한 사람과 날짜 |
|---|---|---|---|
| 운영자 알림 작업 실패 로그 감시 | 알림 작업의 재시도(30·60·120초 ≈ 3.5분)가 끝나 소멸하면 알림이 사라진다. 로그 `작업 실패: operator-alert`가 뜨면 사람이 알게 하는 로그 알림을 만든다(Task 16 minor). 코드 쪽: 재시도를 다 쓴 알림 작업 실패는 ErrorReporter(Sentry)로도 한 번 보고된다(작업 이름·시도 횟수만, 본문 없음; 시험 `operator-alert-job-handler.spec.ts`, P2-12) | 코드는 확인(Sentry 보고) — 로그 감시 설정은 대기(호스팅·Cloud Logging 결정 후). Sentry 쪽에서 `JOB operator-alert` 경로 이벤트 알림 규칙을 만들면 같은 감시가 된다 | |
| Sentry SDK 설치와 시작 거부 기준 | SDK 설치는 끝났다(`@sentry/nestjs`·`sentry_flutter`, f5b6606). `SENTRY_DSN`이 비면 **`DEPLOY_ENV=production`일 때만 시작을 거부**한다(결정됨, 소유자 12/6, R26: 구현 끝. 스테이징은 시작 경고만) | 개발 연결 확인 끝: 서버·앱 시험 오류가 Issues에 들어옴, 개인정보 가려짐. 데이터 지역 **미국(US)** → 처리방침 국외 이전 목록에 Sentry(Task 23). 대기: 운영 DSN, 스테이징 5xx·실기기 릴리스 빌드 확인 | 소유자, 12/11 |
| `STORE_LINK_ADAPTER=real` 켜기 결정 | 운영은 `real`이어야 시작하는데, `real`은 가게가 건 외부 페이지를 읽는다. 네이버 약관 확인(경우 1/2/3) **전에** 켜지면 안 된다 | 대기: 약관 확인 결과, 사진 저작권, 허용 호스트 실측, 스테이징 실제 링크 3개 확인, 소유자 결정(Task 18) | |
| supply-chain 빨강 | 높음 8건: socket.io 경유 `engine.io`·`ws`, prisma 경유 `effect`·`deepmerge-ts`. 의존성을 올려 `yarn audit`가 통과하게 한다. 이게 빨강인 동안 스테이징 자동 배포가 막힌다(Task 8) | 대기: 별도 의존성 올리기 작업. CI 첫 실행도 소유자 push 뒤 | |
| 개발 DB 비밀번호 교체(사고) | Task 7 재검토 중 개발 DB 비밀번호가 하위 에이전트 출력 기록에 남았다. 비밀번호 교체와 기록 삭제는 소유자 결정 | 대기: 소유자(교체 여부와 시점). 운영 비밀번호는 아니다 | |
| 원격 개발 DB 디스크(53100) | 시험에서 `53100 No space left on device`가 여러 번 났다(재실행하면 통과). CI의 `cora_ci` 부하도 더한다(Task 7). 출시 전 최종 e2e는 용량이 정리된 뒤 한 번 깨끗하게 | 대기: 개발 DB 용량 확인(소유자) | |
| `AUTH_ADMIN_ADAPTER=real`(서비스 키 런타임 사용) | 탈퇴 때 Supabase 인증 계정 삭제가 서비스 역할 키를 런타임에 쓴다. 개발·시험은 `fake`(R13), 운영 전환 항목. 운영 `SUPABASE_SERVICE_ROLE_KEY`는 필수(`env.ts`) | 대기: 운영 전환 때 소유자 확인, 스테이징 확인 | |
| 개발 DB 마이그레이션 3개 미적용 | `20261206090000_user_consents`, `20261206100000_account_deletion`, `20261206110000_device_tokens`. 적용 전에는 이 커밋으로 개발 서버(3100)를 띄우지 않는다(로그인이 모두 실패). 스테이징·운영도 같은 순서로 적용 | 대기: 조율 세션이 소유자 답을 받아 적용(`public`에 직접 적용 금지) | |
| Firebase·APNs와 Firebase SDK 승인 | Firebase 프로젝트(스테이징·운영), Android/iOS 앱 등록과 설정 파일, APNs `.p8`, `FCM_SERVICE_ACCOUNT_JSON`. 앱 SDK(`firebase_core`·`firebase_messaging`)는 디스크가 커서 소유자 승인 뒤 `FirebasePushMessaging` 어댑터 Task | 대기: 소유자 준비와 SDK 승인, 스테이징 실기기 확인(Task 15) | |
| iOS Push 기능 | iOS Push Notifications capability(entitlements)와 서명 프로필. 서명은 Task 10 | 대기: Apple 개발자 계정·서명(Task 10) | |
| Resend 도메인 | 계정, 도메인 SPF/DKIM, `RESEND_API_KEY`, `OPERATOR_ALERT_FROM`, `OPERATOR_EMAIL`. 국외 이전 고지 대상(서울 지역 없음, R20) | 대기: 소유자 준비, 처리방침 반영 | |
| SMS 업체와 발신번호 | 벤더 `SmsPort` 어댑터와 Supabase 휴대폰 로그인 스테이징 확인. 소유자 확인: 문자 문구 `[Cora] 인증번호 {code}`, 010 번호만 발송, 만료 안내 문구. 훅 경로 IP 제한(Task 11 minor) | 대기: SMS 업체, 발신번호 등록, 스테이징 Supabase |  |
| 카카오 OAuth 스테이징 확인 | 카카오 개발자 앱, Supabase 카카오 제공자, Redirect URLs `cora://login-callback`, 실기기 두 대. iOS UIScene에서 `cora://` 수신, 제공자 화면 취소 시 쿼리 [확인 필요] | 대기: 소유자 준비(Task 12) | |
| 네이버 로그인(Task 13) | 네이버 앱 준비 뒤 개발 프로젝트에서 A안(OIDC) 시험, 안 되면 B안(서버 중계). 지금 보류 | 대기: 네이버 개발자 앱, 방식 확정(R8) | |
| 배포 환경 | GCP 프로젝트(스테이징·운영), 공유 Artifact Registry, WIF(**환경별**: 제공자 속성 매핑 `attribute.environment=assertion.environment`, 배포 계정마다 `attribute.environment/staging`·`/production`의 `principalSet`만 바인딩. `deploy.md` 2.1 6번), Secret Manager, 관리형 Redis, 도메인, GitHub 환경(`staging`은 브랜치 `main`만, `production`은 태그 `v*`만 배포 가능하게 제한, `deploy.md` 2.5), 첫 서비스 수동 생성, 스테이징 배포·종료 확인·요청 IP 실측(Task 8 Step 3~5). 첫 CI `image` 작업이 이미지 첫 빌드를 검증 | 대기: 소유자 준비 | |
| GitHub 비밀값·CI 첫 실행 | GitHub 비밀값 3개, Actions 한도, `cora_ci` 스키마 생성(조율 세션), push·첫 실행(소유자) | 대기: 소유자 | |
| 스테이징·운영 Supabase 프로젝트 | 프로젝트 생성, Pro 요금제와 일일 백업, 인증 설정, 버킷(`yarn setup:supabase:deploy`: 진입점은 만들어 뒀고 실행은 프로젝트 생성 뒤 매번 소유자 확인) | 대기: 소유자 준비(Task 6 Step 0·5) | |
| 가동 확인 | 운영 `/health` 1분 감시, 알림 수신 확인(`docs/launch/backup-restore.md` 2장) | 대기: 감시 서비스 선택, 계정 | |
| 약관·처리방침 문서와 동의 문구 | 문서 주소 `LEGAL_URL`, 버전 이름, 동의 문구 전체, `REQUIRE_AGE_14`(기본 true) 최종 여부, 나이 확인 화면 문구(Task 23·R12) | 대기: 소유자 확정, 법률 확인 | |
| 쇼츠 자동 읽기: YouTube Data API v3 키 | 교수님 구글 클라우드 계정에서 프로젝트를 만들고 키를 발급해 **API 제한을 YouTube Data API v3로** 건다. 환경변수 `YOUTUBE_API_KEY`와 `YOUTUBE_STATS_ADAPTER=real`. 스테이징·운영은 어댑터와 키 없이는 시작하지 않고, 스테이징에서 fake로 띄우려면 `ALLOW_FAKE_ADAPTERS`에 `YOUTUBE_STATS_ADAPTER`를 적는다. 운영에서 fake는 거부. 하루 할당량 10,000(영상 하나를 읽을 때 1) | 대기: 소유자 준비(계정·키 발급은 소유자가 직접) | |
| 블로그 클릭 추적: `TRACKING_FINGERPRINT_KEY`·`API_PUBLIC_BASE_URL` | `TRACKING_FINGERPRINT_KEY`는 `openssl rand -base64 32`로 만든다(32자 이상, 운영 필수, 한 번 정하면 바꾸지 않는다). `API_PUBLIC_BASE_URL`(끝 슬래시 없이)은 이제 운영에서 필수(추적 링크 `…/t/{코드}`의 앞부분). 둘 다 비면 운영 서버가 시작을 거부한다 | 대기: 소유자 준비(키 값은 비밀 저장소에) | |
| 블로그 클릭 추적: `/t/` 요청의 실제 IP | 스테이징에서 `/t/{코드}`를 열어 서버가 보는 `req.ip`가 독자의 실제 IP인지 확인한다(`TRUST_PROXY_HOPS`). 틀리면 모든 독자가 로드밸런서 IP 하나를 함께 써서 분당 60회부터 클릭이 세지지 않고 600회부터는 전원이 429를 받는다 | 대기: 스테이징 | |
| 클릭·조회수 단가 결정 | 블로그 클릭 단가(임시 기본 200원, 범위 50~1,000원, 50원 단위)와 쇼츠 조회수 단가(1,000회당) 확정. 약관·처리방침 문장 제안은 `.superpowers/sdd/2026-12-15-sns-metrics-auto-shorts-blog/legal-proposal.md` | 대기: 교수님·소유자 결정, 법률 확인 | |
| 탈퇴 확인 화면 문구·보관 기간 | 탈퇴 확인 화면 임시 문구(`task-25-report.md`), 법정 보관 기간. 후속 참여자: drafts(업로드 길이 열리면), 외부 계정(13·14) | 대기: 소유자 확인 | |
| 캔버스 밖 화면 스크린샷(R7) | 인증번호 만료 안내, 만 14세, 동의, 탈퇴 확인 화면의 라이트·다크 스크린샷을 한 번에 시뮬레이터로 확인 | 대기: 조율 세션이 시뮬레이터 배정 | |
| 깨끗한 전체 e2e 한 번 | 최종 단계에서. realtime 단독 반복(Task 16 "push 2건" 경합), `consents` e2e 플레이크(Task 25) 확인 | 대기: 최종 검토 단계 | |
| Task 17·19·20·21·22·27 | AI 초안(폐기), 결제·지급(법률·PG·지급 대행 계약), 조회수·인스타그램·쇼츠(Meta 심사·유튜브 키), 운영 PG·실기기. 1장 1-틈의 `real` 어댑터가 이것들이다 | 대기: 계약·심사·소유자 결정 | |
| Task 24 유니버설 링크 | 초대 링크 기능(8번)이 저장소에 없어 보류(R19) | 해당 없음 — 8번 계획이 저장소에 없음(R19). 앱 링크 도메인이 다른 용도로 필요하면 소유자 결정 | |
| 앱 스토어 제출 | 계획 Task 28은 하지 않는다. 계정·서명·심사는 Task 10과 소유자 | 해당 없음(이 계획 범위 밖), 서명은 대기 | |
| 카카오 "연결 끊기"(회원 탈퇴) | 탈퇴 때 Supabase 인증 계정만 지우고 카카오 쪽 연결 끊기는 부르지 않는다. 카카오 정책상 서비스 탈퇴 때 연결 끊기가 요구되는지 확인하고, 필요하면 Task 13·14의 "외부 계정 참여자"에 카카오를 더한다(최종 검토 M7) | 대기: 카카오 정책 확인(소유자) | |
| 동의 화면에서 탈퇴 불가 | 동의를 요구받는 사용자는 앱에서 회원 탈퇴 화면으로 갈 수 없다(`app_router.dart`가 동의 전에는 `/consent`만 허용, 동의 화면에는 `로그아웃`뿐). 서버는 동의 전에도 `DELETE /me`를 열어 두었다. 고치려면 `consentRequired`일 때 `AppRoutes.accountDeletion`을 허용하고 동의 화면에 `회원 탈퇴` 줄을 둔다(최종 검토 M1) | 대기: 소유자 확인(동의 화면에 `회원 탈퇴` 줄, 캔버스 밖 문구) | |
