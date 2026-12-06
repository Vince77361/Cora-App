# 백업 복구 연습, 가동 확인, 오류 추적 연결

- 상태: **대기: 스테이징 복구 연습.** 이 문서는 틀이다. 복구 연습은 아직 하지 않았고, 아래 기록표는 비어 있다. 가동 확인(감시)도 아직 만들지 않았다. 둘 다 소유자 준비(Supabase Pro, 스테이징 프로젝트, 외부 감시 서비스 계정)가 끝나야 할 수 있다.
- 근거: 설계 `docs/superpowers/specs/2026-11-11-integrations-launch-design.md` 5장 "백업"(Supabase Pro의 일일 백업, 출시 전에 복구를 한 번 해 본다)과 "오류 추적". 계획 Task 9 Step 5.
- 이 문서가 하지 않는 것: 외부 서비스에 접속하거나 계정·감시를 만드는 일. 전부 소유자가 한다.

## 1. 복구 연습

목적: 출시 뒤 데이터가 망가졌을 때 "얼마나 걸려서, 어디까지 되돌아가는지"를 미리 알고, 절차가 실제로 되는지 확인한다.

### 1.1 하기 전에 (소유자 준비)

- [ ] 스테이징 Supabase 프로젝트가 Pro 요금제이고 일일 백업이 켜져 있다. **[확인 필요]** 백업 보관 기간과 요금제별 차이는 Supabase 공식 문서에서 연습 날 확인해 이 문서에 출처 주소와 날짜를 적는다.
- [ ] 연습은 **스테이징에서만** 한다. 운영 프로젝트에는 하지 않는다.
- [ ] 복구하면 그 시점 이후의 스테이징 데이터가 사라진다. 지워져도 되는 데이터인지 확인했다(스테이징은 테스트 데이터뿐이어야 한다).
- [ ] 연습 중에는 스테이징 서버의 쓰기(작업 큐 작업자 포함)가 멈춰 있다. 복구와 쓰기가 겹치면 "잃은 범위"를 잴 수 없다.

### 1.2 절차

1. 시작 시각을 적는다(KST).
2. 기준 표식을 만든다: 스테이징에 테스트 행을 하나 넣고 시각과 값을 기록한다(예: 표식 A). 하루 뒤 일일 백업이 생긴 다음, 표식 B를 넣는다. 복구 뒤 A는 있고 B는 없어야 "백업 시점까지만 돌아온다"를 확인한 것이다.
3. 대시보드에서 가장 최근 일일 백업으로 복구한다. **[확인 필요]** 메뉴 이름과 복구 중 프로젝트가 멈추는지 여부는 공식 문서로 확인한다.
4. 복구가 끝나면 끝 시각을 적는다. 걸린 시간 = 끝 - 시작.
5. 확인한다:
   - [ ] 서버가 새로 뜬다(`/health`가 200).
   - [ ] `yarn check:rls`(읽기 전용 연결로)가 통과한다. 모든 테이블에 RLS가 켜져 있다.
   - [ ] 마이그레이션 상태가 복구 시점의 것이다(배포한 최신 마이그레이션과 맞는지).
   - [ ] 표식 A가 있고 B가 없다.
   - [ ] 장부(결제·지급·환급)의 합이 맞다(복구 시점 기준).
   - [ ] 앱으로 로그인된다(Auth 사용자도 같이 돌아오는지 확인).
   - [ ] Storage 파일(사진)은 DB 백업에 들어 있지 않을 수 있다. **[확인 필요]** 사진 파일이 복구되는지, 안 되면 DB 행만 남고 파일이 없는 상태가 되는지 확인해 적는다.
6. 잃은 범위 = 표식 B의 시각(복구에서 사라진 가장 이른 쓰기) 이후 전부. 일일 백업이면 최악의 경우 하루치다. 시점 복구(PITR)는 쓰지 않는다고 가정하고, 쓴다면 별도 항목으로 적는다.

### 1.3 기록표 (연습 뒤에 채운다)

| 항목 | 값 |
|---|---|
| 연습한 날(KST) | (대기) |
| 프로젝트 | 스테이징 |
| 사용한 백업의 시각 | (대기) |
| 걸린 시간(시작~서버 정상) | (대기) |
| 잃은 범위(어느 시각부터의 쓰기가 사라졌나) | (대기) |
| Storage 파일 복구 여부 | (대기) |
| 막힌 곳, 이상했던 점 | (대기) |
| 공식 문서 출처 주소와 확인 날짜 | (대기) |
| 이 결과를 보고 정한 것(예: 운영도 PITR을 켠다, 복구 안내 문구) | (대기) |

연습을 마치면 이 표를 채우고 맨 위 상태 줄을 "복구 연습 완료(날짜)"로 바꾼다. 못 해 본 항목이 있으면 [확인 필요]로 남긴다.

## 2. 가동 확인 (운영 `/health`)

목적: 서버가 멈추면 사람이 먼저 알게 한다. 설계 5장: 호스팅이나 외부 감시가 운영 `/health`를 1분마다 부르고, 실패하면 `OPERATOR_EMAIL`로 알린다.

- `GET /health`는 인증과 요청 수 제한을 건너뛴다(`api/src/core/health/health.controller.ts`). 응답 내용에 개인정보는 없다.
- 서비스는 소유자가 고른다. 후보: Cloud Run을 쓰므로 Google Cloud Monitoring의 가동 확인(uptime check)과 알림 정책, 또는 외부 감시 서비스. **[확인 필요]** 각 서비스의 최소 확인 간격과 무료 범위는 공식 문서로 확인한다(1분이 되는지).

### 2.1 만드는 순서 (소유자)

1. 확인 대상: `https://api.<도메인>/health`(운영), 스테이징은 `https://staging-api.<도메인>/health`.
2. 간격 1분, 시간 제한은 10초 안팎, 여러 지역에서 확인(한 지역의 일시 장애로 울리지 않게). 연속 2~3회 실패하면 알림이 가게 한다(오탐 줄이기).
3. 알림 받는 곳: 운영자 메일(`OPERATOR_EMAIL`과 같은 주소). 메일이 안 닿는 경우를 대비해 휴대폰 알림 한 가지를 더 둔다(선택).
4. 일부러 서버를 내려(스테이징) 알림이 실제로 오는지 한 번 확인한다. 걸린 시간을 적는다.
5. 아래 표에 만든 서비스, 간격, 받는 주소(마스킹)를 적는다.

| 항목 | 값 |
|---|---|
| 서비스 | (대기) |
| 확인 간격 | (대기) |
| 실패 판정(연속 몇 회) | (대기) |
| 알림 받는 곳 | (대기) |
| 알림이 실제로 온 것을 확인한 날 | (대기) |

## 3. 오류 추적 연결 (Sentry, 나중에)

지금 코드에 있는 것(SDK 없이): 서버 `api/src/core/common/observability/error-reporter.ts`(`ErrorReporter`, `NoopErrorReporter`, `scrubEvent`, `createErrorReporter`, `errorReporterStartupWarnings`), 예외 필터가 5xx만 보고, 앱 `app/lib/core/observability/error_reporter.dart`(`scrubBreadcrumb`, `ErrorReporter`, `ScrubbingErrorReporter`, `installErrorReporting`). `SENTRY_DSN`을 채워도 SDK가 없어서 아직 보내지 않고, 서버는 시작 때 그 사실을 한 줄 경고로 남긴다.

설치는 소유자 승인이 있어야 한다(R24). 승인 뒤 순서(옵션 이름은 설치 때 공식 문서로 다시 확인한다 **[확인 필요]**):

**서버**
1. `cd api && yarn add @sentry/nestjs`.
2. `api/src/instrument.ts`를 만들어 `main.ts`의 맨 첫 import로 둔다. `Sentry.init({ dsn: SENTRY_DSN, environment: SENTRY_ENVIRONMENT ?? NODE_ENV, sendDefaultPii: false, beforeSend: (event) => scrubEvent(event, { requestId: currentRequestId() }) })`. 이동 경로는 `beforeBreadcrumb`에서 데이터를 비운다. DSN이 비면 `init`을 부르지 않는다.
3. `SentryErrorReporter implements ErrorReporter`를 만든다: `Sentry.withScope`로 `requestId` 태그와 `setUser({ id })`만 달고 `captureException`.
4. `createErrorReporter(env)`가 DSN이 있으면 이것을 돌려주게 하고, `errorReporterStartupWarnings`의 "SDK가 아직 설치되지 않아" 경고를 지운다. 필터와 `setupApp`은 바꿀 것이 없다.
5. Sentry의 자체 전역 필터는 붙이지 않는다(`AllExceptionsFilter`가 모든 예외를 이미 받고 5xx만 보낸다. 같이 두면 이중 보고된다).
6. 시험: 가짜 전송으로 `beforeSend`가 `scrubEvent`를 거치는지, DSN이 비면 `init`이 불리지 않는지.

**앱**
1. `cd app && flutter pub add sentry_flutter`(iOS Podfile·Android Gradle 변경이 따라온다. 설치 전에 소유자에게 보인다).
2. `main.dart`에서 `SentryFlutter.init`(`appRunner` 없이: 우리가 이미 `installErrorReporting`으로 전역 오류를 연결했다. `appRunner`를 쓰면 같은 오류가 두 번 간다)을 `config.isDev == false && config.sentryDsn.isNotEmpty`일 때만 부르고, `options.sendDefaultPii = false`, 스크린샷·화면 녹화 끔, `beforeBreadcrumb`와 `beforeSend`에서 `scrubBreadcrumb`를 거친다.
3. `createErrorReporter(config, sink: ...)`에 `Sentry.captureException`을 감싼 sink를 넘긴다.
4. 빌드 때 `--dart-define=SENTRY_DSN=...`(`app/config/dev.example.json`에 키 이름이 있다).
5. 시험: sink가 받은 글에 전화번호·토큰이 없는지(이미 `ScrubbingErrorReporter` 시험이 있다), 개발 빌드에서 보내지 않는지.

**소유자 확인**
- Sentry 계정과 두 DSN(서버, 앱), 조직의 데이터 지역. 국외 이전이면 개인정보 처리방침(Task 23)의 처리 위탁·국외 이전 목록에 Sentry를 넣는다.
- 스테이징과 운영의 `SENTRY_ENVIRONMENT`(staging, production)와 알림 규칙(누구에게 메일을 보낼지).
