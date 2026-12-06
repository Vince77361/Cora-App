# 운영자 알림 메일 — Resend HTTP API

- 확인한 날짜: 2026-12-06 (공식 문서를 읽어 확인했다. 키를 쓰거나 실제 서비스로 나가는 호출은 하지 않았다)
- 범위: Task 16의 서버 쪽(`EmailOperatorAlertAdapter`, 작업 큐의 `operator-alert` 작업). 발송 서비스는 소유자 결정 9("거래형 메일 서비스 + 자기 도메인")에 따라 조율 세션이 Resend로 정했다.
- 표기: **확인** = 공식 문서에서 직접 봄. **[확인 필요]** = 문서에 없거나 모호함(스테이징에서 한 번 관찰).
- 서비스 이름과 SDK는 이 문서, 실제 어댑터 파일, 환경변수 이름에만 나온다. 서버는 SDK 없이 HTTP API를 직접 부른다(새 의존성 없음).

## 1. 계정·키 이름

| 환경변수 | 어디에 | 뜻 |
|---|---|---|
| `OPERATOR_ALERT_ADAPTER` | `api/.env`, 호스팅 | `fake` \| `real`. 운영에서 `fake`면 서버가 시작을 거부한다(`assertNoFakesInProduction`). |
| `RESEND_API_KEY` | 비밀 저장소 | API 키. `real`이면 필수라 비면 시작을 거부한다. |
| `OPERATOR_ALERT_FROM` | 환경변수 | 보내는 주소. `real`이면 필수. 인증된 도메인의 주소여야 한다(`Name <addr@domain>` 형식 가능). |
| `OPERATOR_EMAIL` | 환경변수 | 받는 주소. 쉼표로 여러 개. 운영과 `real`에서 필수. |

- 값은 이 문서에 적지 않는다. 키 이름은 `api/.env.example`에 있다.
- 소유자 준비물: Resend 계정, 보내는 도메인(또는 하위 도메인) 추가와 DNS 인증, API 키, 받을 주소. 스테이징·운영 키를 따로 만든다(키 하나를 환경 둘이 나눠 쓰지 않는다).
- 도메인: 문서는 루트 도메인 대신 하위 도메인(예: `updates.example.com`)에서 보내기를 권한다. 하위 도메인마다 따로 추가한다. 인증이 끝난 도메인은 "그 도메인의 아무 주소"로 보낼 수 있다. 확인 (https://resend.com/docs/dashboard/domains/introduction, 2026-12-06)
- **SPF·DKIM 레코드의 정확한 종류·값**: 위 페이지에는 없다(별도 "도메인 추가" 안내와 대시보드가 보여 준다). **[확인 필요]** 소유자가 대시보드가 보여 주는 레코드를 DNS에 넣고, 인증됨 상태가 되는지 확인한다. DMARC는 선택 사항으로만 언급된다. 확인
- 인증 전 제한: 도메인이 인증되지 않았거나 `from`이 인증 도메인이 아니면 403 `validation_error`가 난다. 테스트용 발신 주소는 계정 소유자의 주소로만 보낼 수 있다. 확인 (오류 문서, 아래 3장)
- API 키 권한: 키는 만들 때 권한을 정하고 도메인으로 제한할 수 있다. **[확인 필요]** 권한 이름("발송만" 등)과 키 접두사는 문서 페이지에 없다. 오류 문서는 "발송 권한만 있는 키"가 발송 외 엔드포인트에서 401 `restricted_api_key`를 받는다고 적으므로, 발송 권한만 주는 키(+가능하면 도메인 제한)를 쓰는 것이 맞다. 우리는 발송 하나만 부른다.

## 2. 쓰는 API

출처: https://resend.com/docs/api-reference/emails/send-email (확인 2026-12-06)

- `POST https://api.resend.com/emails`, 헤더 `Authorization: Bearer <API 키>`, `Content-Type: application/json`. 확인
- 본문(우리가 쓰는 것): `from`(필수, `Name <email@example.com>` 형식 가능), `to`(필수, 문자열 또는 배열, 최대 50), `subject`(필수), `text`(선택. 없으면 html에서 만든다). 확인
  - 우리는 `text`만 보낸다(HTML을 만들지 않아 본문에 마크업이 섞일 일이 없다). `to`는 항상 배열이다.
- 성공 응답: `{ "id": "<메일 ID>" }`. 서버는 `id`가 문자열인지만 확인하고 값은 쓰지 않는다. 확인
- 멱등 키: 헤더 `Idempotency-Key`(선택, 요청마다 고유, 최대 256자, **24시간 뒤 만료**). 확인
  - 우리는 알림마다 만든 `alertId`(UUID)를 넣는다. 작업 큐가 같은 알림을 다시 보내도(첫 시도가 응답만 놓친 경우) 메일은 한 통이다. 같은 키로 본문이 달라지면 409 `invalid_idempotent_request`인데, 재시도는 같은 본문이라 나지 않는다.

## 3. 오류와 재시도

출처: https://resend.com/docs/api-reference/errors (확인 2026-12-06)

| 응답 | 이름 | 뜻 | 서버의 `ExternalServiceError` |
|---|---|---|---|
| 400 | `validation_error` / `invalid_idempotency_key` | 필드가 잘못됨 / 멱등 키가 1~256자가 아님 | `REJECTED 400` |
| 401 | `missing_api_key` / `restricted_api_key` / `validation_error` | 키가 없음 / 발송 전용 키로 다른 엔드포인트 / 키가 틀림·삭제됨 | `REJECTED 401` |
| 403 | `validation_error`(도메인 미인증, 테스트 발신은 소유자 주소만), `suspended_api_key`, `email_above_quota` 등 | | `REJECTED 403` |
| 409 | `concurrent_idempotent_requests` | 같은 키의 요청이 진행 중 | `REJECTED 409` |
| 409 | `invalid_idempotent_request` | 같은 키를 다른 본문으로 재사용 | `REJECTED 409` |
| 422 | `missing_required_field` 등 | 필수 필드 없음 | `REJECTED 422` |
| 429 | `rate_limit_exceeded` / `daily_quota_exceeded` / `monthly_quota_exceeded` | 초당 한도 / 일간 한도(UTC 자정에 초기화) / 월간 한도 | `REJECTED 429` |
| 500 | `application_error` | 예상 못 한 오류 | `UNAVAILABLE 500` |
| 503 | `dns_lookup_failed` / `service_unavailable` | 일시 장애 | `UNAVAILABLE 503` |
| 시간 초과·네트워크 실패 | | | `TIMEOUT` / `UNAVAILABLE` (`forService`) |

- 문서가 다시 해 볼 만하다고 하는 것: 429(`rate_limit_exceeded`, `daily_quota_exceeded`), 500, 503. 400·401·403·422는 다시 보내도 같다. 확인
- **재시도 정책(우리가 정했다)**: 어댑터는 한 번만 보내 보고 실패하면 던진다. 재시도는 작업 큐가 한다 — `operator-alert` 작업은 **처음 한 번 + 다시 시도 3번 = 총 4번**(BullMQ `attempts: 4`, 지수 백오프 30초·60초·120초). 오류 종류와 상관없이 같은 횟수로 다시 시도한다(설정 오류도 1~2분 안에 풀리는 경우가 있고, 비용이 없다). 4번 다 실패하면 같은 길로 다시 알리지 않고(끝없이 이어지므로) 서버 오류 로그(`작업 실패: operator-alert key=…`)만 남는다.
- `readJson`은 4xx를 모두 `REJECTED`로 분류해 429·409(일시적일 수 있음)도 `REJECTED`로 보인다. 작업 큐는 종류와 상관없이 재시도하므로 동작은 같다.
- 로그에는 종류와 상태 코드만 남는다. 제목·본문·받는 주소·API 키·응답 본문은 남기지 않는다.

## 4. 한도와 요금

- 기본 한도: 팀당 초당 10건, 모든 API 키가 나눠 쓴다. 응답 헤더 `ratelimit-limit`·`ratelimit-remaining`·`ratelimit-reset`·`retry-after`(초)가 온다. 확인 (https://resend.com/docs/api-reference/rate-limit, 2026-12-06)
  - 우리 알림은 드물어 한도에 닿을 일이 거의 없다. 닿아도 429를 작업 큐의 백오프가 받는다(`retry-after`는 읽지 않는다).
- 건당 요금·무료 구간·일간/월간 한도 숫자: **[확인 필요]** 이번에 읽은 페이지에 없다. 소유자가 요금 페이지를 확인한다. 이 작업의 시험과 확인에 실제 발송은 없었다.

## 5. 개인정보

- 메일 본문에 개인정보가 새지 않게 모든 알림 제목·본문이 `sanitizeAlertBody`/`sanitizeAlertSubject`를 지나 나간다. 가리는 것: 전화번호(국내 휴대폰·지역·인터넷·수신자부담, `+82`), 이메일 주소, 주민등록번호, JWT·Bearer·`token=` 꼴, 길이 32 이상의 무작위 문자열, 인증번호. 가리지 않는 것: UUID, ISO 시각, 운영 명령. 계좌번호는 일반 규칙으로 가릴 수 없어 알림에 싣지 않는 것으로 막는다.
- 가림은 큐에 올리기 전(Redis에 개인정보가 머물지 않게)과 보내기 직전(큐를 거치지 않은 호출이 생겨도) 두 번 한다. 두 번 해도 결과가 같다.
- 서버 위치·국외 이전: **[확인 필요]** 이번에 읽은 페이지에는 데이터 저장 지역이 없다(발송 지역 선택만 언급). 메일에는 가려진 알림 본문과 받는 주소가 들어가므로 개인정보처리방침에 "운영 알림 메일 발송 위탁"을 적을지 소유자가 정한다.
