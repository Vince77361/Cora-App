# 관리자 웹 — 11/23 회의 반영 (다) 묶음 설계

작성 2026-11-25. 근거: 11/23 회의 R21(분쟁 때 관리자를 방에 넣기)·R25(모니터링은 관리자 페이지)·R32(관리자 페이지도 만든다), 대조 보고서 4장 ①(추천 (나) 읽기 중심 최소 웹)과 ⑤(중재 참여는 ①과 함께), 공통 브리프 `.superpowers/meeting-1123-brief.md`.

표기: `[코드]` 코드로 읽은 것(경로:줄) · `[추정]` 추정 · `[확인 필요]` 확인 못 한 것 · `[제안]` 기획 캔버스에 없는 새 문구 · `Ruling:` 이 설계가 정한 것(형식 `무엇을 — 왜 — 틀리면 비용`).

우선 규칙: 공통 모델(`2026-11-11-collaboration-common-model.md`)이 기능 설계보다 앞서지만, 회의와 충돌하면 회의를 따른다(소유자 2026-11-25). 이 문서가 고치는 공통 모델·기술 스택의 줄은 9장에 있다.

앱(Flutter)에는 이 묶음의 새 화면이 없다. 서버 모듈 하나(`api/src/admin/`)와 서버가 내주는 정적 웹 페이지가 전부다. 운영팀 메시지는 기존 앱의 안내 줄로 보인다(6장).

---

## 0. 요약

| 정할 것 | 결론 |
|---|---|
| 어디에 올리나 | **Nest 서버가 같은 주소의 `/admin`에서 정적 HTML·JS·CSS를 내준다.** 빌드 도구·새 패키지 없음(`NestExpressApplication.useStaticAssets`와 Node 내장 모듈만). 기본은 꺼짐(`ADMIN_WEB_ENABLED`) |
| 운영자 인증 | 앱 사용자(Supabase Auth)와 **분리된 운영자 계정**(`operators`). 암호(scrypt, Node 내장) + **TOTP 6자리**(RFC 6238, Node 내장 HMAC). 세션은 서버 DB에 두고 브라우저에는 `HttpOnly`·`Secure`·`SameSite=Strict` 쿠키만. IP 허용 목록, 로그인 요청 수 제한, 5회 실패 잠금 |
| 권한 | 역할 셋: `VIEWER`(읽기) · `OPERATOR`(멈춤·재개·신고 처리·대화 보기·운영팀 메시지) · `ADMIN`(돈 명령 포함 전부) |
| 운영 명령 | 기존 13개와 같은 날 들어오는 새 명령 둘(`resolve-delivery`·`clear-creator-text`, 3.7)을 버튼으로. 서버가 `parseOpsArgs` → `OpsRunner.execute`를 그대로 부른다(규칙·감사를 새로 쓰지 않는다). 돈 명령은 **확인 단계**(미리보기 → 대상 확인 글자 입력 → TOTP 재입력) |
| 감사 기록 | 기존 `ops_audit_logs`에 그대로 남기고 `operator_id`를 더한다. 로그인·로그아웃·거절은 보안 로그(`securityLog`) |
| 운영자가 대화방에 말하기 | **운영자를 방 참여자로 넣지 않는다.** 서버가 안내 줄(`SYSTEM`)을 새 코드 `OPERATOR_NOTE`로 넣고 "Cora 운영팀: …"으로 보인다. 지금 앱이 고칠 것 없이 보여 준다 |
| 읽기 화면(MVP) | 처리할 일(홈) · 협업 목록 · 협업 상세 · 신고 목록 · 대화 보기 · 감사 기록. 알림·작업 실패 목록은 보류 |

Ruling 수: 17(R1~R17).

---

## 1. 현행 [코드]

### 1.1 운영 명령

- 명령 13개가 `api/src/ops/commands/command-specs.ts:21` `COMMAND_SPECS`에 있다: halt, resume, resume-settlement, force-refund, force-payout, retry-payout, retry-refund, refund-payment, confirm-evidence, resolve-dispute, resolve-report, show-conversation, show. 플래그 종류는 `uuid | int | text`.
- 진입점은 CLI뿐이다. `api/src/ops-main.ts:9` "HTTP로 열지 않는다", `api/src/ops/ops.module.ts:14` "컨트롤러 없음". `OpsModule`은 `OpsRunner`를 export한다(`ops.module.ts:28`) [코드].
- **운영 명령에는 인증이 없다.** 서버 환경변수(`DATABASE_URL` 등)에 닿을 수 있는 사람이 곧 운영자다. `--operator`는 자유 입력 문자열이고 검증하지 않는다(`ops-args.ts`의 `ParsedOpsCommand.operator`) [코드]. `OPS_*` 환경 키는 없다(`api/.env.example` 전체에 없음) [코드].
- 읽기 전용(`show`)이 아닌 명령은 `--operator`·`--reason`이 필수이고 `ops_audit_logs`에 한 줄을 남긴다(`command-specs.ts:19-20`, `ops.repository.ts:68` `writeAudit`). `OpsRunner.execute`는 명령마다 요청 ID `ops:<명령>:<uuid>`와 보안 로그 `OPS_COMMAND`(`ALLOWED|DENIED|FAILED`)를 남긴다(`ops.runner.ts:28-75`) [코드].
- `ops_audit_logs` 칸: `command, collaboration_id?, operator(text), reason, detail(json)`(`schema.prisma:936`) [코드]. 운영자 신원은 문자열뿐이다.
- `show-conversation`은 대화방의 최근 메시지(기본 50, 최대 200)를 출력하고 읽은 사실을 감사 기록에 남긴다(`command-specs.ts:99`, `ops.repository.ts:72-101`, `ops.service.ts:840`) [코드].

### 1.2 앱 사용자 인증

- 전역 가드 셋이 `api/src/auth/auth.module.ts:24-26`의 순서로 돈다: IP 요청 수 제한 → `AuthGuard`(Supabase JWT, `Authorization: Bearer`) → 사용자 요청 수 제한. `@Public()`이 붙은 경로만 인증을 건너뛴다(`public.decorator.ts`) [코드].
- 사용자 역할은 `UserRole = STORE | BRAND | CREATOR`뿐이다(`schema.prisma:12`). **운영자 역할이나 관리자 표시는 없다** [코드].
- 사용자 요청 수 제한은 인증된 사용자가 없으면 건너뛴다(`rate-limit.module.ts:38` `skipIf`) [코드].
- 보안 헤더는 helmet 기본값(CSP `script-src 'self'` 포함)이다(`app.setup.ts:76`) [코드]. 본문이 있는 요청은 JSON만 받는다(`app.setup.ts` `requireJsonBody`).

### 1.3 대화방

- 대화방은 협업과 일대일이다(`Conversation.collaborationId @unique`, `schema.prisma:1406`; 공통 모델 1장) [코드].
- 참여자는 `conversation_members`의 두 사람(~~사장님·브랜드~~ 광고주 (2026-11-26, 광고주 통합 M1)와 크리에이터)이고, 모든 읽기·쓰기가 `requireMember`로 막힌다(`conversations.service.ts:785`) [코드].
- 안내 줄은 `kind = SYSTEM`, `senderId = null`, 코드와 값만 저장하고 문구는 읽을 때 서버가 만든다(`conversations.service.ts:248` `postSystem`, `system-lines.ts` `renderSystemLine`) [코드].
- 앱은 서버가 만든 안내 줄 글을 그대로 가운데 줄로 그린다(`app/lib/features/chat/presentation/pages/chat_thread_page.dart:390` `SystemLine`). 모르는 `MessageKind`도 안내 줄로 읽는다(`chat_wire.dart:17` `_ => MessageKind.system`) [코드].
- 안내 줄(`SYSTEM`)에는 푸시를 보내지 않는다(`message-notifier.ts:88`) [코드].

### 1.4 공통 모델·기술 스택

- 공통 모델 2장 "운영자의 개입": "관리자 웹은 여전히 만들지 않는다."(125행). 기술 스택 "하지 않는 것": "웹 버전, 관리자 웹 페이지 (필요해지면 별도 설계)"(55행). 9번 계획도 "관리자 웹"을 첫 출시 제외로 적었다(`2026-11-11-integrations-launch.md:1010`) [코드].

---

## 2. 어디에 올리나 (가장 중요한 결정 1)

| 안 | 내용 | 새 의존성 | 보안 | 1인 운영 비용 |
|---|---|---|---|---|
| **A. Nest가 정적 페이지를 내준다** | `api/admin-web/`의 `index.html`·`*.js`·`*.css`를 `useStaticAssets`로 `/admin`에 붙이고, API는 `/admin/api/*` | **없음**(`@nestjs/platform-express`의 `NestExpressApplication.useStaticAssets`. `express`는 `api/package.json`의 직접 의존성이 아니라서 `import express`로 `express.static`을 부르지 않는다. 이미 `app.setup.ts:7`이 `NestExpressApplication`을 쓴다) | 같은 출처라 CORS가 필요 없고 쿠키를 `SameSite=Strict`로 둘 수 있다. helmet CSP 기본값을 그대로 쓴다(인라인 스크립트 금지 → 스크립트는 파일로) | 배포가 서버 하나. 서버 이미지에 폴더 하나 더 |
| B. 별도 정적 사이트 | 정적 호스팅(Cloud Storage·Netlify 등)에 따로 올림 | 호스팅 계정·배포 설정 | 출처가 달라 CORS와 `SameSite=None` 쿠키가 필요하다. 공격면이 넓다 | 배포 두 곳 |
| C. Flutter web | 지금 앱에 web 대상을 더해 관리자 화면을 Dart로 | Flutter web 빌드(디스크·빌드 시간), 앱 패키지 영향 | 웹 토큰 저장이 `localStorage`로 흐르기 쉽다(보안 기본선 위반 위험) | 앱 코드와 섞이고 빌드가 무겁다 |

**Ruling R1: 안 A — Nest가 `/admin`에서 정적 페이지를 내준다. 프레임워크·번들러 없이 손으로 쓴 HTML·바닐라 JS(ES 모듈)·CSS다 — 새 패키지와 빌드 도구를 들이지 않는 유일한 안이고 같은 출처라 쿠키·CSRF가 가장 단순하다 — 틀리면 화면이 커질 때 바닐라 JS가 버거워진다(그때 B나 프레임워크로 옮기며 `/admin/api`는 그대로 쓴다).**

세부:
- 파일 위치: `api/admin-web/`(서버 코드 `api/src/`와 분리, TypeScript 빌드 대상 밖). 정적 경로는 `join(__dirname, '..', 'admin-web')` 같이 `dist` 기준으로 잡는다. 운영 이미지가 이 폴더를 복사하는지는 9번 계획의 Dockerfile에서 확인 `[확인 필요]`.
- 켜고 끄기: `ADMIN_WEB_ENABLED=on|off`(비우면 off). off면 `/admin`과 `/admin/api/*` 모두 404다(경로가 있는지도 드러내지 않는다).
- 브라우저: 교수·PM의 데스크톱 크롬·사파리 최신판만 지원. 모바일 웹 배치는 하지 않는다(가로 1024px 이상 기준) `[제안]`.
- 디자인: 기획 캔버스 시안이 없다(브리프 ⑦). 색은 `app/lib/core/theme`의 라이트·다크 토큰 값을 CSS 변수로 옮겨 적고 `prefers-color-scheme`로 바꾼다. 표·버튼·대화 상자 세 가지 모양만 쓴다. 디자이너 손은 나중.

---

## 3. 운영자 인증·권한·감사 (가장 중요한 결정 2)

근거: Vince_Wiki `wiki/patterns/security-baseline.md`(로컬 사본 `~/Documents/Obsidian Vault/Vince_Wiki/wiki/patterns/security-baseline.md`를 읽음, 2026-08-07판, OWASP ASVS 5.0.0 기준). 이 문서가 요구하는 것 중 여기에 닿는 것: 인증과 인가 분리, 서버가 역할을 검사, deny-by-default·최소 권한, 웹 세션은 `HttpOnly`·`Secure`·`SameSite` 쿠키(토큰을 `localStorage`에 두지 않음), 인증 경로의 요청 수 제한, 비밀값을 URL·로그에 두지 않음, 로그아웃·만료 때 서버 세션 무효화, 중요한 변경과 보안 실패를 감사 로그에, 운영 권한을 환경별로 분리.

### 3.1 운영자 계정을 앱 사용자와 나눈다

| 안 | 내용 | 판단 |
|---|---|---|
| A. 앱 사용자(Supabase Auth)에 운영자 표시 | `users`에 `is_operator` 같은 칸 + 웹에서 Supabase JS로 로그인 | Supabase JS(새 의존성)가 웹 토큰을 `localStorage`에 둔다(기본선 위반). 앱 계정 하나가 털리면 돈 명령까지 열린다. 사장님 앱 계정을 교수에게 만들어 줘야 한다 |
| **B. 서버 자체 운영자 계정** | 새 테이블 `operators`, 서버 세션 쿠키 | 의존성 없음(Node `crypto`의 `scrypt`·`randomBytes`·`createHmac`·`timingSafeEqual`). 앱 인증과 경계가 완전히 갈린다 |
| C. 호스팅 앞단 인증(IAP·Basic Auth) | Cloud Run IAP 등 | 호스팅이 아직 정해지지 않았고(9번 계획 결정 7) 로컬 개발에서 시험할 수 없다. 운영자 신원이 서버 감사 기록에 안 남는다 |

**Ruling R2: 운영자는 앱 사용자와 분리된 `operators` 계정으로 로그인한다(안 B) — 앱 토큰과 돈 명령의 권한 경계를 가르고, 웹에 토큰을 두지 않으며, 새 패키지가 필요 없다 — 틀리면 계정 관리 화면을 하나 더 만든 비용(CLI 두 개 정도)이 남는다.**

### 3.2 로그인

- 아이디(`login`, 영소문자·숫자·`.`·`-` 3~40자) + 암호(12자 이상, 최대 128자) + TOTP 6자리. 세 가지가 한 요청에 간다(`POST /admin/api/session`).
- 암호는 `scrypt`(N=2^17, r=8, p=1, 솔트 16바이트, 키 32바이트 — OWASP 암호 저장 권고의 scrypt 값)로 저장한다. 비교는 `timingSafeEqual`.
- **Ruling R3: 모든 운영자에게 TOTP(RFC 6238, 30초, SHA-1, 6자리, 앞뒤 한 칸 허용)를 필수로 한다 — 운영 명령이 되돌릴 수 없는 돈 작업(강제 환급·지급)이고 교수·PM은 암호를 다른 서비스와 같이 쓸 수 있다 — 틀리면(너무 번거롭다면) 로그인 때마다 휴대폰 인증 앱을 여는 수고뿐이다. TOTP는 Node 내장 HMAC으로 30줄 안팎이라 새 패키지가 필요 없다.**
  - TOTP 비밀값은 `common/crypto/secret-box.ts`의 `seal`/`open`으로 새 키 `ADMIN_TOTP_KEY`(32바이트 base64, `PAYOUT_ACCOUNT_KEY`·`SNS_TOKEN_KEY`와 다른 값)로 암호화해 저장한다.
  - 같은 코드를 두 번 쓰지 못하게 마지막으로 받은 시간 칸 번호(`totp_last_step`)를 저장하고 그 이하는 거절한다(재사용 방지).
  - 시각은 `Clock`에서 받는다(시험이 시각을 고정한다).
- 실패 처리: 같은 계정 5회 연속 실패면 15분 잠금(`locked_until`). 응답은 아이디가 없든, 암호가 틀리든, 코드가 틀리든, 잠겼든 모두 같은 401 "아이디, 암호, 인증 코드를 확인해 주세요." `[제안]`(계정이 있는지 드러내지 않는다). 잠금 사실은 보안 로그에만 남는다.
- 요청 수 제한: `POST /admin/api/session`과 `POST /admin/api/setup`은 IP당 분당 10회(`@Throttle`로 기존 `ip` 제한을 이 경로만 좁힌다).

### 3.3 계정 만들기 — CLI로 만들고 웹에서 마무리

- 소유자가 운영 서버 환경에서 CLI로 만든다: `yarn ops operator-add --login <아이디> --name <표시 이름> --role <VIEWER|OPERATOR|ADMIN> --operator <실행자> --reason <이유>`. 출력은 **한 번만 보이는 설정 코드**(무작위 24자, 24시간 유효, DB에는 해시만)다.
- 운영자가 `/admin/setup` 화면에서 아이디 + 설정 코드를 넣으면 서버가 TOTP 비밀값을 만들어 **한 번만** 보여 준다(인증 앱에 "설정 키 직접 입력"으로 넣는다. QR 그림은 새 패키지가 필요해 하지 않는다 `[제안]`). 운영자는 새 암호와 인증 앱의 첫 코드를 넣어 설정을 끝낸다. 설정 코드는 URL에 넣지 않는다(입력 칸으로만).
- `yarn ops operator-disable --login <아이디> ...`: 계정을 끄고 그 계정의 세션을 모두 끝낸다. `operator-reset`(설정 코드 재발급, 암호·TOTP 초기화)도 같은 틀이다.
- 이 세 명령은 `CommandSpec`에 `cliOnly: true`를 더해 웹 버튼 목록에서 뺀다(웹에서 운영자를 만들 수 없다 — 웹 계정이 털려도 계정을 늘릴 수 없다).
- **Ruling R4: 운영자 계정의 생성·끄기·재설정은 CLI에서만 한다 — 서버 환경에 닿는 사람(소유자)만 권한을 줄 수 있어야 하고, 계정 관리 화면을 만들지 않아도 된다 — 틀리면 교수·PM 계정을 소유자가 매번 만들어 줘야 하는 수고(몇 명뿐이라 작다).**

### 3.4 세션

- 로그인이 성공하면 무작위 32바이트 토큰을 쿠키 `cora_admin`에 `HttpOnly; Secure; SameSite=Strict; Path=/admin`로 보낸다. DB(`operator_sessions`)에는 토큰의 SHA-256만 저장한다.
- 유효 시간: 마지막 요청 뒤 30분(유휴), 로그인 뒤 최대 8시간(절대). 로그아웃(`DELETE /admin/api/session`)·계정 끄기·재설정은 서버 행을 끝낸다(`revoked_at`).
- 로컬 개발(`http://localhost`)에서 `Secure` 쿠키: 크롬은 `localhost`를 보안 출처로 다뤄 받는다. 사파리는 `[확인 필요]`. 안 되면 `NODE_ENV=development`에서만 `Secure`를 빼는 분기를 둔다(운영에서는 항상 `Secure`).
- **Ruling R5: 세션은 서버 DB 행 + `HttpOnly` 쿠키로 하고 JWT를 쓰지 않는다 — 로그아웃·계정 끄기 때 즉시 무효화돼야 한다(기본선 "서버측 session 무효화") — 틀리면 요청마다 DB 한 번 읽는 비용(운영자는 몇 명뿐이라 무시할 만함).**

### 3.5 CSRF·출처

- 쿠키가 `SameSite=Strict`라 다른 사이트에서 보낸 요청에는 쿠키가 붙지 않는다.
- 그에 더해 상태를 바꾸는 요청(`POST`·`DELETE`)은 헤더 `X-Cora-Admin: 1`이 있어야 하고 `Origin`이 서버 자신의 출처여야 한다. 사용자 정의 헤더는 다른 출처에서 보내려면 사전 요청(CORS)이 필요하고, 이 서버는 CORS를 열지 않는다.
- 본문은 JSON만(기존 `requireJsonBody` 그대로).

### 3.6 접근 제한

- **IP 허용 목록** `ADMIN_WEB_ALLOWED_IPS`: 쉼표로 나눈 IP·CIDR(IPv4·IPv6). Node 내장 `net.BlockList`(`addAddress`·`addSubnet`)로 검사한다(새 패키지 없음). 요청 IP는 기존 `trust proxy`(`TRUST_PROXY_HOPS`)가 정한 `req.ip`를 쓴다.
- 규칙: 비우면 개발에서는 모두 허용, **운영(`NODE_ENV=production`)에서 `ADMIN_WEB_ENABLED=on`인데 비어 있으면 서버가 시작을 거부한다.** 모두 허용하려면 `*`를 직접 적어야 한다(의식적으로 고르게).
- **Ruling R6: IP 허용 목록은 운영에서 반드시 적게 하되 `*`(모두 허용)도 고를 수 있게 한다 — 교수·PM이 집·학교 등 여러 곳에서 접속하면 고정 IP 목록이 현실적이지 않을 수 있고, 그때는 TOTP가 막는다 — 틀리면(`*`로 열어 두면) 공격면이 인터넷 전체가 된다. 추천 기본값은 소유자·교수·PM의 학교·사무실 IP다(소유자 확인 Q2).**
- 허용 목록 밖의 요청은 404(경로를 드러내지 않는다)로 답하고 보안 로그에 `ADMIN_DENIED`(`reason: IP`)를 남긴다.
- 모든 `/admin/api/*` 응답에 `Cache-Control: no-store`.

### 3.7 권한(역할)

| 할 수 있는 일 | VIEWER | OPERATOR | ADMIN |
|---|---|---|---|
| 처리할 일·협업 목록·협업 상세(`show`)·신고 목록·감사 기록 보기 | O | O | O |
| `halt`, `resume`, `resolve-report` | | O | O |
| `clear-creator-text`(크리에이터 소개·블로그 지우기, (나) 묶음 Ruling 17) | | O | O |
| 대화 보기(`show-conversation`), 운영팀 메시지(`post-note`) | | O | O |
| `retry-payout`, `retry-refund` (같은 중복 방지 키로 다시 보내기만) | | O | O |
| `force-refund`, `force-payout`, `refund-payment`, `resume-settlement`, `confirm-evidence`, `resolve-dispute` | | | O |
| `resolve-delivery`(납품 이의 처리, (가) 묶음. `reject`는 수수료까지 돌려주는 돈 명령) | | | O |

- 서버가 명령마다 역할을 검사한다(deny-by-default: 표에 없는 명령·역할 조합은 403). 웹이 버튼을 숨기는 것은 편의일 뿐이다.
- 마지막 두 줄(`resolve-delivery`·`clear-creator-text`)은 다른 묶음((가)·(나))이 만드는 명령이다. 역할 표에는 미리 올려 두고(그래야 deny-by-default에 막히지 않는다), 명령이 아직 `COMMAND_SPECS`에 없으면 `GET /admin/api/commands`가 내려 주지 않으므로 웹은 버튼을 그리지 않는다. 그래서 이 묶음이 그 명령들보다 먼저 실행돼도 깨지지 않는다.
- **Ruling R7: 역할을 셋으로 두고 돈의 결과를 바꾸는 명령(환급·지급 금액을 정하거나 정산을 확정하는 6개와 납품 불인정 환급을 하는 `resolve-delivery`, R15)은 `ADMIN`만 — 브리프 ①의 "명령 3~4개"보다 넓게 13개 전부를 웹에 열되, 돈 결과를 정하는 명령은 가장 좁은 역할에 둔다 — 틀리면 교수·PM에게 줄 역할을 소유자가 다시 정하면 된다(코드는 표 하나). 누구에게 어떤 역할을 줄지는 소유자 확인 Q1.**

### 3.8 되돌릴 수 없는 명령의 확인 단계

돈 명령(`force-refund`, `force-payout`, `refund-payment`, `resume-settlement`, `confirm-evidence`, `resolve-dispute`, `resolve-delivery`)은 세 단계를 거친다. `resolve-delivery`는 `--decision reject`일 때만 돈이 움직이지만 서버가 값을 보고 갈라 두면 규칙이 두 곳에 생기므로 `confirm`도 같은 확인 단계를 지난다(R15).

1. **미리보기**: 명령 폼을 열면 웹이 같은 협업의 `show` 결과(단계, 장부 계정별 잔액, 결제·지급·환급 상태)를 폼 위에 보여 준다. 기존 명령에 "모의 실행"이 없으므로 새로 만들지 않고 `show`를 미리보기로 쓴다.
2. **대상 확인**: 협업 ID의 앞 8자를 직접 입력해야 실행 버튼이 켜진다. `force-payout`은 지급액을 한 번 더 입력해 두 값이 같아야 한다. 이유(`reason`, 5~500자)는 모든 쓰기 명령에 필수(기존 CLI 규칙 그대로).
3. **TOTP 재입력**: 실행 요청에 새 TOTP 코드(`stepUpCode`)를 함께 보낸다. 서버가 검사한다(로그인 때 쓴 코드는 재사용 방지로 거절되므로 새 코드여야 한다).

- 확인 대화 상자 문구 `[제안]`: 제목 "되돌릴 수 없는 명령이에요", 본문 "실행하면 돈이 바로 움직이고 되돌릴 수 없어요. 대상과 금액을 확인해 주세요.", 버튼 "실행" / "취소".
- 돈 명령이 아닌 쓰기 명령(`halt`, `resume`, `resolve-report`, `retry-*`, `post-note`)은 이유 입력 + "실행할까요?" 한 번 확인만.
- 같은 요청을 두 번 누르는 것: 버튼을 요청 중에 끈다. 서버 쪽은 기존 명령이 단계·상태로 이미 막는다(예: 이미 `REFUNDED`인 협업의 `force-refund`는 `OpsError`) [코드: `ops.service.ts:379`].
- **Ruling R8: 돈 명령은 미리보기(`show`) + 대상 ID 앞 8자 입력 + TOTP 재입력의 세 단계를 거친다 — 되돌릴 수 없는 돈 작업이고 1인 운영이라 두 사람 승인(4-eyes)은 할 수 없다 — 틀리면(너무 번거롭다면) 단계를 줄이는 것은 웹 코드만 고치면 된다.**
- **Ruling R15: `resolve-delivery`는 `ADMIN` + 확인 단계(돈 명령)로, `clear-creator-text`는 `OPERATOR`로 역할 표에 올린다 — 역할 표는 deny-by-default라 올리지 않으면 두 명령이 웹에서 모든 역할에 403이고, `reject`는 수수료까지 돌려주는 돈 명령인데 TOTP 재입력 대상에 없으면 안 된다 — 틀리면(교수·PM에게 납품 이의를 맡기고 싶다면) 역할 표 한 줄을 `OPERATOR`로 바꾸면 된다(확인 단계는 역할과 따로 걸려 그대로다).**

### 3.9 명령 실행 경로 — 기존 규칙을 그대로 부른다

- `POST /admin/api/commands/:name`, 본문 `{ values: { [flag]: string|number }, reason?: string, stepUpCode?: string }`.
- 서버는 (1) `:name`이 `COMMAND_SPECS`에 있고 `cliOnly`가 아닌지, (2) 역할 표, (3) 돈 명령이면 `stepUpCode`를 검사한 뒤, (4) `values`의 키가 그 명령의 플래그 이름 목록 안에 있는지 확인하고 명령줄 배열을 만든다: `[name, ...flags.map(f => `--${f}=${값}`), '--operator=web:<login>', '--reason=<reason>']`. `--이름=값` 형태라 값이 `--`로 시작해도 다음 옵션으로 읽히지 않는다. (5) 기존 `parseOpsArgs`가 형식(uuid·int·text)·필수 여부를 검사하고, (6) `OpsRunner.execute`가 실행·감사·보안 로그를 맡는다.
- 응답은 `{ exitCode: 0|1, lines: string[] }`. 웹은 줄을 그대로 보여 준다(경고 줄 포함).
- `--operator`는 클라이언트가 보내지 않는다. 서버가 세션의 운영자로 채운다(`web:<login>` — 감사 기록에서 CLI 실행과 웹 실행을 가른다).
- **Ruling R9: 웹 명령은 새 서비스 메서드를 만들지 않고 `parseOpsArgs` → `OpsRunner.execute`를 그대로 부른다 — 돈 규칙·잠금·감사가 CLI와 한 길이어야 어긋나지 않는다 — 틀리면 출력이 사람이 읽는 줄이라 웹이 구조화된 결과를 못 쓰는 불편(MVP에서는 충분).**

### 3.10 감사 기록

- `ops_audit_logs`에 `operator_id uuid null`(→ `operators.id`)을 더한다(additive). 웹에서 실행한 명령은 `operator = 'web:<login>'`과 `operator_id`가 함께 남는다. CLI는 지금처럼 `operator_id = null`.
  - `OpsRunner.execute`가 `operator_id`를 받도록 `ParsedOpsCommand`에 선택 칸 `operatorId?: string`을 더하고 `OpsActor`를 거쳐 `writeAudit`까지 넘긴다.
- 보안 로그(`securityLog`)에 새 사건 `ADMIN_LOGIN`(`ALLOWED|DENIED`, `reason: BAD_CREDENTIALS|LOCKED|TOTP_REUSED`), `ADMIN_LOGOUT`, `ADMIN_DENIED`(`reason: IP|ROLE|CSRF|SESSION`)을 더한다. 아이디·암호·코드·토큰 원문은 넣지 않는다(`userId` 칸에 운영자 id만).
- 읽기 기록: 대화 내용을 읽는 것은 지금처럼 `show-conversation`이 감사 기록을 남긴다. 목록 읽기는 감사 기록에 남기지 않는다(개인정보가 적고 줄이 너무 많아진다). 신고 상세(신고자가 쓴 글)는 `OPERATOR` 이상만 본다.
- 보존: `ops_audit_logs`는 지우지 않는다(기존 규칙). `operator_sessions`는 끝난 지 90일 뒤 정리 `[제안]`(작업 등록은 9번 계획의 정리 작업과 함께, 이 계획에서는 하지 않는다).

### 3.11 보안 완료 기준(기본선 DoD 대응)

| 기본선 항목 | 이 설계 |
|---|---|
| 자산·공격자·경계 | 자산: 보관금, 대화 내용. 공격자: 운영자 계정 탈취, 다른 사이트의 CSRF, 앱 사용자의 관리자 경로 접근. 경계: `/admin/api`(운영자 세션) ↔ 나머지 API(Supabase JWT) |
| 인증·객체 권한 시험 | e2e: 세션 없음 401, 앱 사용자 JWT로 `/admin/api` 401, VIEWER의 `halt` 403, OPERATOR의 `force-refund` 403, 꺼진 계정·만료 세션 401, IP 밖 404, `X-Cora-Admin` 없는 POST 403 |
| 입력 검증·크기 | DTO `whitelist`·`forbidNonWhitelisted` + `parseOpsArgs`. 본문 100kb(기존) |
| 오류·요청 ID | 기존 `AllExceptionsFilter`·요청 ID 그대로 |
| 로그에 비밀값 없음 | 암호·코드·설정 코드·쿠키를 로그·감사·응답에 넣지 않는다(시험으로 확인) |
| 감사 | 3.10 |
| 의존성 | 새 패키지 없음 |

---

## 4. 읽기 화면 (MVP)

화면 이름과 문구는 모두 `[제안]`. 개인정보는 최소: 사람은 표시 이름(가게 이름, 크리에이터 활동명~~, 브랜드 이름~~ (2026-11-26, 광고주 통합 M16))과 사용자 id 앞 8자만. 전화번호·이메일·계좌·주소는 어떤 화면에도 내지 않는다.

| 화면 | 꼭 필요한 이유 | 내용 | 최소 역할 |
|---|---|---|---|
| **W1 로그인** · **W2 처음 설정** | 3.2·3.3 | 아이디·암호·인증 코드 / 아이디·설정 코드 → TOTP 키 표시 → 새 암호·첫 코드 | 없음 |
| **W3 처리할 일(홈)** | 운영자가 매일 볼 곳 하나 | 묶음별 건수와 목록: 멈춘 협업(`HALTED`), **납품 이의**(멈춘 협업 가운데 멈춤 사유가 `DELIVERY_DISPUTED`인 것 — 사장님이 "문제가 있어요"를 눌러 `resolve-delivery`를 기다린다. 멈춘 협업 묶음과 겹쳐 보이지 않도록 이 줄은 앞 묶음에서 빼고 따로 센다), 미처리 신고, 이의 제기된 정산(`DISPUTED`), 캡처로 만든 확인 전 정산(`UNCONFIRMED` + `CAPTURE`, `confirm-evidence` 대상), 실패한 지급(`FAILED`)·지급일 지난 `PENDING` 지급, `PENDING`·`FAILED` 환급. 각 줄은 협업 상세로 간다 | VIEWER |
| **W4 협업 목록** | R23·R25 "진행 상황 모니터링" | 단계 필터(전체·진행 중·멈춤·끝남), 협업 id 검색. 칸: id 앞 8자, 종류, 단계(한국어 이름), 가게·캠페인 이름, 보관액(승인 결제의 `amount_escrow`), 기한(가게 오퍼 `submit_due_at`, 집계 중이면 `counting_ends_at`, **납품 확인 대기면 확인 행의 `confirm_due_at`** — 제공 혜택만 협업은 `counting_ends_at`이 비어 있어 이 칸이 비면 안 된다), 마지막 변경 시각. 단계가 `COUNTING`이고 납품 확인 행이 `PENDING`이면 단계 이름 옆에 "납품 확인 대기"를 덧붙인다 `[제안]`(새 `stage`는 없다. (가) 묶음 설계 4장). 50개씩 커서 페이지 | VIEWER |
| **W5 협업 상세** | 명령의 출발점 | `show` 출력(줄 그대로), 이 협업의 감사 기록(최근 20), 대화방 링크(W7), 역할에 맞는 명령 버튼(3.8). 명령 폼은 `GET /admin/api/commands`가 내려 주는 플래그 목록으로 만든다(협업 id 칸은 미리 채움). 멈춤 사유가 `DELIVERY_DISPUTED`(납품 이의)이면 `resolve-delivery`의 두 버튼 "납품 인정"(`--decision confirm`)·"납품 불인정·환급"(`--decision reject`) `[제안]`을 그린다. 단 `GET /admin/api/commands`에 그 명령이 없으면(아직 (가) 묶음이 안 들어왔거나 역할이 모자라면) 버튼을 그리지 않는다 | VIEWER(버튼은 역할별) |
| **W6 신고 목록** | 공통 19장 "신고와 운영자의 일" | 미처리/처리됨 탭. 칸: 접수 시각, 대상 종류(사용자·대화방), 사유, 대상의 협업(있으면 W5 링크), 신고자 글(OPERATOR 이상), "처리 완료" 버튼(`resolve-report`) | VIEWER |
| **W7 대화 보기** | R21 중재 | `show-conversation` 결과(최근 50, 더 보기 200) + 운영팀 메시지 입력 칸(6장). 열 때마다 감사 기록 한 줄 | OPERATOR |
| **W8 감사 기록** | 누가 언제 무엇을 했는지 | 최근 100줄: 시각, 명령, 협업 id 앞 8자, 실행자, 이유 | VIEWER |

- 납품 이의 묶음과 `confirm_due_at` 칸은 (가) 묶음의 `delivery_confirmations`(`2026-11-25-meeting-1123-collab-rules-design.md` 4장)를 읽는다. 이 묶음은 (가) 계획 1 뒤에 실행한다는 전제다. 먼저 실행하게 되면 이 묶음과 기한 표시는 빼고 (가)가 들어온 뒤에 잇는다.
- 목록 API는 새 `admin` 모듈의 저장소가 읽기 전용 질의로 만든다(`AdminReadRepository`). 다른 모듈의 내부 파일을 import하지 않고 Prisma 질의만 한다(`OpsRepository`가 이미 여러 테이블을 읽는 것과 같은 방식).
- **Ruling R10: MVP 화면은 W1~W8 여덟 개로 한다. 알림 발송 기록·작업 큐 실패 목록은 넣지 않는다 — 작업 큐 실패는 DB가 아니라 Redis(BullMQ)에 있어 새 읽기 경로가 필요하고, 돈에 닿는 실패(지급·환급 실패)는 W3이 DB에서 이미 보여 준다. 정산 멈춤·조회수 읽기 실패는 운영자 메일(`OperatorAlertPort`)이 알린다 — 틀리면 알림이 안 간 사용자를 운영자가 모르는 것(사용자 문의로 알게 됨).**
- `refund-payment`(협업에 반영되지 못한 승인 결제)의 대상을 자동으로 찾는 목록은 보류한다(감지 규칙 `[확인 필요]`). W5의 `show`가 결제 목록을 보여 주므로 거기서 버튼을 쓴다.

---

## 5. 서버 구조

```
api/src/admin/
  admin.module.ts            # ADMIN_WEB_ENABLED일 때만 컨트롤러를 등록(아니면 404)
  admin-auth.controller.ts   # POST/DELETE /admin/api/session, POST /admin/api/setup/{start,finish}, GET /admin/api/me
  admin-read.controller.ts   # GET /admin/api/{todo,collaborations,collaborations/:id,reports,audit-logs}
  admin-commands.controller.ts # GET /admin/api/commands, POST /admin/api/commands/:name
  admin-session.guard.ts     # 쿠키 → 세션 → 운영자, 유휴·절대 만료, CSRF 헤더·Origin
  admin-ip.guard.ts          # ADMIN_WEB_ALLOWED_IPS(net.BlockList)
  admin-roles.ts             # 역할 표(3.7)와 돈 명령 목록(3.8)
  operator-auth.service.ts   # 로그인·설정·잠금·세션 만들기
  operator-credentials.ts    # scrypt 해시·비교, TOTP 만들기·검사(순수 함수, Clock 주입)
  admin-commands.service.ts  # 3.9의 명령줄 조립 → parseOpsArgs → OpsRunner.execute
  admin-read.service.ts
  operators.repository.ts    # operators, operator_sessions
  admin-read.repository.ts   # 목록 읽기 질의
api/admin-web/
  index.html, login.html, setup.html, app.js, api.js, views/*.js, style.css
```

- 모든 `/admin/api/*` 핸들러는 `@Public()`(Supabase 가드를 건너뜀)과 `@UseGuards(AdminIpGuard, AdminSessionGuard)`(로그인·설정 경로는 IP 가드만)를 함께 단다. `@Public()`만 있고 운영자 가드가 빠진 핸들러가 없도록 **모듈 시험이 컨트롤러 메타데이터를 훑어 확인한다**(빠지면 실패).
- `AdminModule`은 `OpsModule`(export된 `OpsRunner`)과 `ConversationsModule`(6장의 `postSystem`)을 import한다.
- 정적 파일은 `setupApp`에서 `ADMIN_WEB_ENABLED`일 때만 `(app as NestExpressApplication).useStaticAssets(adminWebDir, { prefix: '/admin', index: 'index.html' })`로 `/admin`에 붙인다(`fallthrough`는 기본값 true로 둔다. 정적 파일이 없는 `/admin/api/*`는 404로 끝내지 않고 Nest 라우터로 넘어가야 한다). `/admin/api`가 정적 서빙에 가로막히지 않는지 `[확인 필요: 정적 미들웨어와 Nest 라우터 순서 — 시험으로 확인]`.
- **Ruling R17: 정적 서빙은 `express.static`이 아니라 `NestExpressApplication.useStaticAssets`로 한다 — `express`는 직접 의존성에 없어 런타임 `import express`가 선언되지 않은 전이 의존성에 기대게 되고(`@types/express`만 직접 의존성이다), `useStaticAssets`는 이미 쓰는 `@nestjs/platform-express`의 API다 — 틀리면(옵션이 모자라면) 정적 파일 몇 개를 직접 읽어 내주는 컨트롤러로 바꾸는 비용(관리자 웹 파일이 열 개 안팎이라 작다).**
- 관리자 컨트롤러 전부(`admin-auth`·`admin-read`·`admin-commands`·`admin-conversations`)에 `@ApiExcludeController()`를 단다. Swagger 문서는 등록된 컨트롤러로 만들어지므로(`api/src/openapi.ts:6-11` [코드]) 달지 않으면 `ADMIN_WEB_ENABLED`가 켜진 세션에서만 `/admin/api` 경로가 OpenAPI에 들어가 `./scripts/gen-api.sh`가 `app/packages/cora_api`를 켜짐 여부에 따라 다르게 만든다. 이미 같은 방식이 있다(`payments.webhook.controller.ts:13`, `payments.dev.controller.ts` [코드]). 앱은 관리자 API를 쓰지 않는다.
- 설정(`config/env.ts`): `ADMIN_WEB_ENABLED`(on|off, 기본 off), `ADMIN_WEB_ALLOWED_IPS`(문자열, 운영+on이면 필수), `ADMIN_TOTP_KEY`(32바이트 base64, 운영+on이면 필수, 형식 검사). `.env.example`에 키 이름과 설명만 더한다.
- **Ruling R11: 관리자 웹은 운영에서 기본 꺼짐이고, 켤 때 IP 목록·TOTP 키가 없으면 서버가 시작을 거부한다 — 기존 "운영에서 가짜 구현이면 시작 거부"와 같은 방식으로 설정 실수를 시작 시점에 잡는다 — 틀리면 켜는 날 키 두 개를 더 넣는 수고.**
- **Ruling R16: 관리자 API를 OpenAPI·생성 클라이언트에서 뺀다(`@ApiExcludeController()`) — 앱이 쓰지 않는 경로가 `app/packages/cora_api`에 섞이면 환경변수에 따라 생성물이 달라지고 다른 계획의 `gen-api` 커밋과 부딪힌다 — 틀리면(웹 쪽에서 타입이 필요해지면) 관리자 API는 손으로 쓴 JSON 모양을 `api/admin-web/api.js`에 둔다(웹은 바닐라 JS라 생성 클라이언트를 어차피 쓰지 않는다).**

### 5.1 DB (additive)

- enum `operator_role`(`VIEWER`, `OPERATOR`, `ADMIN`).
- `operators`: `id uuid pk`, `login text unique`(소문자 검사 제약), `display_name text`, `role operator_role`, `password_hash text null`, `totp_secret_sealed text null`, `totp_last_step bigint null`, `failed_count int default 0`, `locked_until timestamptz null`, `setup_token_hash text null`, `setup_expires_at timestamptz null`, `disabled_at timestamptz null`, `created_at`, `updated_at`, `deleted_at`.
- `operator_sessions`: `id uuid pk`, `operator_id uuid fk`, `token_hash text unique`, `created_at`, `last_seen_at`, `expires_at`, `revoked_at null`, `ip text`(감사용 — 운영자 본인 것만), 인덱스 `(operator_id)`.
- `ops_audit_logs.operator_id uuid null` fk → `operators.id`.
- 새 두 테이블은 RLS만 켜고 정책을 만들지 않는다. 직접 SQL에 `public.`을 쓰지 않는다.

---

## 6. 운영자가 대화방에 말하기 (가장 중요한 결정 3, R21)

### 6.1 선택지

| 안 | 내용 | 앱 변경 | DB 변경 | 판단 |
|---|---|---|---|---|
| **A. 안내 줄로 넣는다** | 서버가 `SYSTEM` 메시지를 새 코드 `OPERATOR_NOTE`, 값 `{ text }`로 넣는다. 문구는 "Cora 운영팀: {text}" | **없음**(앱은 서버가 만든 안내 줄 글을 그대로 그린다) | 없음 | 가장 작다. 운영자는 방의 참여자가 아니다 |
| B. 새 메시지 종류 `OPERATOR` | `MessageKind`에 `OPERATOR`를 더하고 앱이 "Cora 운영팀" 이름표가 달린 말풍선으로 그림 | 앱 말풍선 위젯·생성 클라이언트 재생성 | enum 값 하나 | 보기는 낫지만 앱 화면이 새로 필요(시안 없음). 생성된 클라이언트가 모르는 enum 값을 받으면 깨질 수 있다 `[확인 필요]` |
| C. 운영자를 참여자로 | `conversation_members`에 운영자 행 + 역할 칸 | 참여자 2명 가정(`other = members.find(...)`, `conversations.service.ts:194`)을 다 고쳐야 함 | 운영자가 `users` 행이어야 함(앱 사용자와 분리 원칙 R2와 충돌) | 가장 크다 |

**Ruling R12: 안 A — 운영팀 메시지는 `SYSTEM` 안내 줄(`OPERATOR_NOTE`)로 넣고 운영자는 방 참여자가 되지 않는다 — 앱을 고치지 않고 오늘의 앱에서 바로 보이고, 참여자 모델(2인)과 (가) 묶음의 방 개정을 건드리지 않는다 — 틀리면 안내 줄이 가운데 회색 글이라 눈에 덜 띄는 것(나중에 안 B로 바꿀 때 저장된 행은 그대로 쓴다: 코드·값만 저장하므로).**

### 6.2 규칙

- 명령: 새 운영 명령 `post-note`. 플래그 `--conversation <uuid>`, `--text <text>`, `--operator`, `--reason`. CLI와 웹 둘 다. 감사 기록에 한 줄(`detail`에 글자 수만, 본문은 메시지 행에 있으므로 중복 저장하지 않는다).
- 글: 앞뒤 공백 제거 뒤 1~500자(코드 포인트), 제어 문자 거절(기존 `text-validation.ts` 규칙).
- 문구(서버 `renderSystemLine`): `OPERATOR_NOTE` → `Cora 운영팀: ${text}` `[제안]`. 보는 사람이 누구든 같다.
- 보낼 수 있는 방: 상태가 `OPEN`인 방. 닫힌 방(차단)·요청 방(`REQUESTED`)·거절된 방은 409 "지금은 이 대화방에 메시지를 보낼 수 없어요." `[제안]`.
- **볼 수 있고 보낼 수 있는 조건(웹)**: 그 방이나 방의 두 사람 중 하나에 걸린 신고가 있거나(처리 여부 무관), 방의 협업이 `HALTED`이거나 정산이 `DISPUTED`일 때만. 아니면 403 "신고나 분쟁이 있는 대화만 볼 수 있어요." `[제안]`. CLI의 `show-conversation`은 지금 규칙 그대로(서버 환경에 닿는 사람은 이미 DB 전체에 닿는다).
- **Ruling R13: 웹에서 대화를 읽고 말하는 것은 신고·멈춤·이의가 있는 방으로 한정한다 — 운영자라도 사적인 대화를 볼 이유가 없을 때 보지 않게 한다(기본선 "민감정보 최소화") — 틀리면 신고 없이 분쟁을 알게 된 경우(전화 문의 등) 먼저 `halt`로 멈춰야 볼 수 있는 한 단계가 더 생긴다.**
- 첫 운영팀 메시지 전에 따로 "운영팀이 들어왔어요" 줄은 넣지 않는다. 메시지 자체가 "Cora 운영팀:"으로 시작한다.
- 푸시: 지금은 안내 줄에 푸시를 보내지 않는다(`message-notifier.ts:88`). `OPERATOR_NOTE`만 예외로 두 사람 모두에게 기존 `MESSAGE` 알림으로 보낸다. 알림 문구 "Cora 운영팀이 메시지를 보냈어요." `[제안]`. 방별 알림 끄기(`mutedAt`)는 존중하지 않는다(운영팀 연락은 놓치면 안 된다) — 이 점은 소유자 확인 Q4.
- 사용자의 답: 사용자는 지금처럼 방에 쓰고, 운영자는 W7에서 읽는다(실시간 알림은 하지 않는다. 신고·멈춤 메일이 이미 간다).
- 운영자 이름은 드러내지 않는다(항상 "Cora 운영팀"). 누가 썼는지는 감사 기록에 있다.

### 6.3 (가) 묶음과의 계약

(가) 묶음(`2026-11-25-meeting-1123-collab-rules-design.md`, 이 문서를 쓰는 시점에 아직 없음)은 공통 1장 "대화방은 협업과 일대일"을 고쳐 **제안(오퍼) 단계에서 방을 연다**. 이 묶음이 (가)에 기대는 것과 (가)에 지키라고 하는 것만 적는다.

| # | 인터페이스 | 이 묶음이 가정하는 것 | (가)가 바꾸면 |
|---|---|---|---|
| K1 | 방 찾기 | 방은 id로 찾는다. 협업에서 방으로 가는 길(`conversations.collaboration_id` 또는 (가)가 정하는 새 연결)이 하나 있다. 오퍼에서 방으로 가는 길도 하나 있다 | 관리자 읽기 저장소의 질의 두 줄(`collaborationId`→방, 방→협업)을 (가)의 칸에 맞춰 고친다 |
| K2 | 방의 두 사람 | `conversation_members`에 두 사람(의뢰자·크리에이터)이 계속 있다. 방에서 협업이 아직 없을 수 있다(오퍼 단계) | `OpsRepository.readConversation`이 지금 `include: collaboration`으로 두 사람을 얻는다(`ops.repository.ts:72-101`). (가)가 `collaboration_id`를 null 가능으로 바꾸면 **(가) 계획이 이 함수를 `members` 기준으로 고친다**(같은 파일을 두 계획이 고치지 않게 (가) 쪽 몫으로 둔다) |
| K3 | 안내 줄 | `ConversationsService.postSystem(conversationId, code, params, tx?)`가 공개 메서드로 남는다. `SystemCode`에 값을 더하는 방식이 그대로다 | `OPERATOR_NOTE` 추가는 이 묶음이 `system-lines.ts`에 한다. (가)도 새 코드를 더하면 같은 파일의 목록 두 곳(`SystemCode`, `SYSTEM_CODES`)에 줄만 더한다(먼저 들어간 쪽 뒤에 이어 쓴다) |
| K4 | 감사 기록의 협업 칸 | `ops_audit_logs.collaboration_id`는 null 가능이다(이미 그렇다). 오퍼 단계 방의 `post-note`·`show-conversation`은 협업 칸이 null이고 `detail`에 `conversationId`(와 (가)가 주면 `offerId`)를 남긴다 | 없음 |
| K5 | 대화 열람 조건 | 6.2의 조건(신고·`HALTED`·`DISPUTED`)은 협업 기준이다. 오퍼 단계 방은 돈이 없으므로 "그 방이나 두 사람에 걸린 신고"만으로 열린다 | (가)가 오퍼 단계 방에 신고 대상을 더하면(예: 대상 종류 `OFFER`) 조건 질의에 한 줄 더한다 |
| K6 | 방 상태 | `OPEN`일 때만 보낸다. (가)가 오퍼 단계의 새 상태를 더하면 "양쪽이 쓸 수 있는 상태"에만 보낸다 | 상태 이름을 (가) 설계에서 받아 조건에 넣는다 |

---

## 7. 영향 범위

| 종류 | 무엇 |
|---|---|
| 설계 문서 | 공통 모델 2장 "운영자의 개입"(125행), 기술 스택 "하지 않는 것"(55행) — 9장. 9번 설계·계획의 "관리자 웹 첫 출시 제외"(`2026-11-11-integrations-launch.md:1010`)는 이 설계로 대체된다(그 줄은 이 묶음이 고치지 않고 9번 계획 실행 때 읽는다 — 9장 표의 참고) |
| 테이블 | 새 `operators`, `operator_sessions`, enum `operator_role`; `ops_audit_logs.operator_id` 추가 |
| API | 새 `/admin/api/*`(5장). 기존 앱 API는 바뀌지 않는다 |
| 운영 명령 | 새 `post-note`, `operator-add`, `operator-disable`, `operator-reset`. `CommandSpec.cliOnly` 추가. `ParsedOpsCommand.operatorId?` 추가 |
| 서버 파일 | `ops/commands/command-specs.ts`, `ops/ops-args.ts`, `ops/ops.runner.ts`, `ops/ops.service.ts`(post-note, operatorId 전달), `ops/ops.repository.ts`(writeAudit에 operator_id), `conversations/system-lines.ts`, `conversations/message-notifier.ts`, `common/logging/security-log.ts`, `config/env.ts`, `app.setup.ts`, `app.module.ts` |
| 앱 | 코드 변경 없음. 운영팀 안내 줄이 기존 대화 화면에 보이는지만 시뮬레이터로 확인 |
| 환경 키 | `ADMIN_WEB_ENABLED`, `ADMIN_WEB_ALLOWED_IPS`, `ADMIN_TOTP_KEY`(값은 소유자가 넣는다) |

---

## 8. 보류

| 항목 | 이유 | 필요한 소유자 확인 |
|---|---|---|
| 알림 발송 기록·작업 큐(BullMQ) 실패 목록 화면 | 데이터가 Redis에 있어 새 읽기 경로가 필요하다. 돈에 닿는 실패는 W3가 본다 | 운영해 보고 필요하면 별도 작업 |
| `refund-payment` 대상 자동 찾기 | 감지 규칙(늦은 승인·이중 결제)이 설계에 없다 | 결제 설계 담당 확인 |
| 웹에서 운영자 계정 관리 | R4(CLI 전용) | 운영자가 많아지면 |
| 운영팀 말풍선(안 B) | 시안 없음, 앱 변경 필요 | 디자이너 시안 뒤 |
| 사용자 이용 정지·콘텐츠 숨김 해제 명령의 웹 버튼 | 그 명령들이 아직 없다(공통 19장이 "더한다"고만 함) `[코드: COMMAND_SPECS에 없음]` | 명령이 생기면 역할 표에 한 줄 |
| 두 사람 승인(4-eyes) | 1인 운영 | 운영 인원이 늘면 |
| 지표 대시보드(매출·협업 수 그래프) | MVP 밖, 회의는 "모니터링"만 말함 | 교수·PM 요청 시 |

이 묶음의 일이 아니지만 11/23 회의에서 나온 것 가운데 **이번 개발에서 하지 않는 것**(브리프 "이번에 하지 않는 것")이다. 관리자 웹은 이 항목들의 화면이나 버튼을 만들지 않는다.

| 항목 | 이유 | 필요한 소유자 확인 |
|---|---|---|
| 입찰 공고형(R15·R16·R20) | 자막상 입찰을 하는 쪽(사장님이냐 크리에이터냐)이 갈리고 교수의 비딩 설계를 기다린다 | 입찰 주체와 교수 비딩 설계가 정해진 뒤 별도 설계 |
| 모집 중만 노출·보증금·3회 거절(R10) | 자막이 불명확해 규칙이 확정되지 않았다 | 규칙 문장을 소유자가 확정 |
| 틱톡 노출(R5) | 자막상 불명확하고 연동(포트)이 없다 | 노출을 원하는지, 어떤 방식인지 |
| 유료 콘텐츠 10개·결제 상품(R12 일부) | 결제 상품이 새로 생기고 설계가 없다. 기본 3개 노출만 한다 | 유료 상품으로 팔지, 값은 얼마인지 |
| 블로그 사진 자동 추출(R4 일부) | 법(저작권·약관) 확인 전이다. 앱 안에서 본인 블로그를 보여 주는 것만 한다 | 법 검토 결과 |

---

## 9. 공통 모델·기술 스택 개정

이 묶음이 고치는 줄은 둘뿐이다(다른 줄은 (가) 묶음 몫).

| 문서 | 줄 | 지금 | 바꾼 뒤 |
|---|---|---|---|
| `2026-11-11-collaboration-common-model.md` 2장 "운영자의 개입" | 125행(개정 시점 128행) | "관리자 웹은 여전히 만들지 않는다." | "(2026-11-25 개정) 읽기 중심 관리자 웹을 만든다. 운영 명령을 버튼으로 부르는 같은 길이고, 운영자 인증·권한·운영팀 메시지는 `2026-11-25-meeting-1123-admin-web-design.md`를 따른다(Ruling R1·R2·R12)." |
| `2026-11-11-tech-stack-design.md` "하지 않는 것" | 55행 | "웹 버전, 관리자 웹 페이지 (필요해지면 별도 설계)" | "웹 버전 (관리자 웹은 2026-11-25에 만들기로 바뀌었다 — 서버가 `/admin`에서 내주는 정적 페이지, `2026-11-25-meeting-1123-admin-web-design.md` Ruling R1)" |

**Ruling R14: 공통 모델 125행과 기술 스택 55행을 위와 같이 고친다 — 회의 R25·R32 "관리자 페이지가 필요하다"가 기존 "만들지 않는다"와 충돌하고 소유자가 회의 우선으로 정했다(2026-11-25) — 틀리면(관리자 웹을 다시 접으면) 두 줄을 되돌리고 `admin` 모듈을 끄면 된다(`ADMIN_WEB_ENABLED=off`가 기본이라 운영 영향 없음).**

참고(고치지 않음): `2026-11-11-integrations-launch.md:1010`("관리자 웹 … 첫 출시 제외")은 이 개정으로 낡는다. 9번 계획을 실행할 때 출시 점검에 "관리자 웹을 켜면 IP 목록·TOTP 키·운영자 계정이 준비됐는지"를 더한다(이 묶음 계획 Task 12가 9번 계획 쪽에 메모만 남긴다).

---

## 10. 소유자 확인

| # | 질문 | 추천 |
|---|---|---|
| Q1 | 교수·PM에게 줄 역할 | 교수 `OPERATOR`, PM `OPERATOR`, 소유자만 `ADMIN`. 돈 명령은 소유자가 직접 |
| Q2 | 운영 IP 허용 목록 | 처음엔 소유자·학교·사무실 IP를 적고, 집에서 써야 하면 `*` + TOTP |
| Q3 | 관리자 웹을 운영에 켜는 시점 | 9번 계획(실제 연동·출시)의 스테이징에서 먼저 켜 보고 출시 때 운영에 켠다 |
| Q4 | 운영팀 메시지가 방별 알림 끄기를 무시해도 되는가 | 무시한다(운영 연락은 놓치면 안 됨) |
| Q5 | TOTP 필수가 교수·PM에게 받아들여질지 | 필수 유지(돈 명령이 되돌릴 수 없음). 안 되면 VIEWER만 TOTP 면제하는 안이 다음 |
