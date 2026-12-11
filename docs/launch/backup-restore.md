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

## 3. 오류 추적 (Sentry)

- 상태: **SDK 연결 코드는 끝났고, 켜는 일은 대기: 소유자 준비(DSN).** 서버(`@sentry/nestjs` 11.23.0)와 앱(`sentry_flutter` 10.7.0)을 소유자 승인(A안, R24)으로 설치하고 연결했다. DSN이 없으면 둘 다 아무것도 보내지 않는다. 실제 전송은 스테이징에서 DSN을 넣고 일부러 5xx를 내 Sentry 화면에서 확인하기 전까지 시험하지 않았다.

### 3.1 코드에 있는 것

**서버** (`api/src/core/common/observability/`)
- `error-reporter.ts`: `ErrorReporter`, `NoopErrorReporter`, `createErrorReporter(env)`(DSN이 없으면 SDK를 불러오지도 않고 Noop, 있으면 SDK를 한 번 시작해 `SentryErrorReporter`, 시작에 실패하면 서버를 죽이지 않고 Noop과 경고 한 줄), `errorReporterStartupWarnings`.
- `sentry-error-reporter.ts`: SDK를 직접 부르는 곳은 `loadSentrySdk` 하나뿐. `buildSentryOptions`는 `dataCollection`으로 사용자 정보·쿠키·본문·쿼리·DB 값·지역 변수·소스 줄을 모두 끄고(SDK 11은 `sendDefaultPii` 대신 이 옵션을 쓴다), `tracesSampleRate`·`profile*`은 적지 않아 성능 추적과 프로파일링이 꺼진 상태이며, 서버 이름을 보내지 않고, 콘솔 로그가 이동 경로로 쌓이지 않게 `Console` 통합을 뺀다. `beforeSend`는 `scrubEvent`다.
- `scrub-event.ts`(`scrubEvent`): 요청 본문·쿼리·쿠키·`request.env` 삭제, 헤더는 허용 목록(`user-agent`, `content-type`, `content-length`, `accept`, `x-request-id`), 사용자는 ID만, `server_name`·`extra` 삭제, `contexts`는 `runtime`·`os`·`trace`만, 오류 메시지·`message`·`logentry`·이동 경로 글의 전화번호·이메일·토큰 가림, 이동 경로 `data`와 스택 프레임 `vars` 삭제.
- 예외 필터는 5xx·알 수 없는 오류만 보고하고(4xx와 일시 오류 `UNAVAILABLE`은 안 보냄), 보고 실패가 응답을 바꾸지 않는다. `main.ts`는 앱을 만들기 전에 SDK를 시작하고(시작 중 오류와 처리되지 않은 예외도 잡히게), 종료 신호에서 `app.close()` 뒤에 최대 2초 `flush`한다.
- Sentry 자체 전역 필터(`SentryGlobalFilter`)와 `SentryModule`은 붙이지 않았다(`AllExceptionsFilter`가 모든 예외를 이미 받는다. 같이 두면 이중 보고).
- 작업 큐 작업자(`core/jobs`)와 운영 명령(`yarn ops`) 안에서 난 오류는 필터를 거치지 않아 아직 보고하지 않는다(처리되지 않은 예외는 SDK가 잡는다). 필요해지면 따로 붙인다.

**앱** (`app/lib/core/observability/`)
- `sentry_setup.dart`의 `setUpErrorReporting`을 `main`이 가장 먼저 부른다. **릴리스 빌드이고, 운영 설정(`CORA_ENV=prod`)이고, `SENTRY_DSN`이 있을 때만** SDK를 켠다. 켜는 데 실패해도 앱은 뜬다.
- 이중 보고 방지: SDK 자체의 `FlutterError`·`PlatformDispatcher` 통합이 오류를 잡고, 우리 `installErrorReporting`은 SDK가 꺼진 빌드(개발, DSN 없음)에서만 단다(그때는 아무것도 안 보낸다). 이유와 대안은 `sentry_setup.dart` 머리말.
- `sentry_scrub.dart`: `beforeSend`/`beforeBreadcrumb`가 부르는 `scrubSentryEvent`·`scrubSentryBreadcrumb`. 요청 본문·쿼리·쿠키, `extra`, 서버 이름 삭제, 헤더는 허용 목록, 사용자는 ID만, 기기 이름 삭제, `contexts`는 허용 목록, HTTP 이동 경로 주소의 `?…`·`#…` 삭제, 글과 값의 전화번호·이메일·`Bearer`·토큰 가림(`scrubBreadcrumb`).
- 옵션: `sendDefaultPii=false`, 성능 추적(`tracesSampleRate` 없음, 자동 성능 추적·터치 추적·프레임 추적 끔), 화면 사진·뷰 계층 첨부 끔, 터치와 `print` 이동 경로 끔.
- 빌드: `--dart-define=SENTRY_DSN=...`(키 이름은 `app/config/dev.example.json`). 운영 빌드에서만 의미가 있다.
- 알려진 한계: 네이티브 충돌(iOS·Android 크래시)은 네이티브 SDK가 직접 보내 Dart의 `beforeSend`를 지나지 않는다. 사용자·요청 정보를 싣지 않고 이동 경로는 Dart 쪽에서 이미 거른 것이 동기화된다. 소유자가 이 점을 알고 있어야 한다.
- iOS·Android 네이티브 빌드(Pods·Gradle 의존성 추가)는 이번 작업에서 돌리지 않았다. 첫 빌드 때 확인한다 **[확인 필요]**.

### 3.2 소유자 준비 (남은 일)

- [x] Sentry 계정과 DSN 두 개(서버, 앱). 개발용 두 프로젝트를 만들고 연결을 확인했다(12/11, 아래 "켜고 나서 확인" 참고). 운영 DSN은 운영 배포 때 채운다. 서버는 `SENTRY_DSN`(비밀 값, `docs/launch/deploy.md` 2.3의 비밀 보관 규칙), 앱은 릴리스 빌드의 `--dart-define=SENTRY_DSN`.
- [x] 스테이징과 운영을 가르는 기준은 `DEPLOY_ENV`(staging, production) 하나다(결정됨, 소유자 12/6, R26). Sentry의 `environment` 태그도 이 값을 쓴다(`SENTRY_ENVIRONMENT`는 없앴다). `DEPLOY_ENV=production`이면 `SENTRY_DSN`이 비었거나 SDK를 시작하지 못할 때 서버가 시작을 거부하고, `staging`이면 시작 경고만 남긴다(`error-reporter.ts`의 `errorReporterStartupWarnings`). 운영 DSN은 위 첫 항목과 데이터 지역 확인 뒤에 채운다.
- [x] **데이터 지역 확인.** Sentry 조직의 데이터 저장 지역은 **미국(US)**이다(소유자 12/11). 국외 이전이므로 개인정보 처리방침(Task 23)의 처리 위탁·국외 이전 목록에 Sentry를 넣는다(남은 일, 처리방침 본문은 아직 바꾸지 않음).
- [ ] 알림 규칙(5xx가 몇 번 나면 누구에게 메일), 보관 기간, 팀 접근 권한.
- [ ] **켜고 나서 확인(스테이징):** 일부러 5xx를 내 Sentry 이벤트에 요청 본문·쿼리·헤더(authorization, x-forwarded-for)·이메일·전화번호·토큰·서버 이름이 없는지 눈으로 확인한다. 앱은 릴리스 빌드로 오류를 내 같은 것을 본다. (개발 DSN으로 먼저 확인함, 12/11: 서버·앱 시험 오류가 Issues에 들어왔고 전화번호·이메일·토큰은 `[phone]`·`[email]`·`[token]`으로, 사용자는 id만, 서버 이름 없음. 스테이징 5xx와 실기기 릴리스 빌드 확인은 남음.)
