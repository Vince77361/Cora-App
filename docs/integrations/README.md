# 실제 연동 문서 틀

서비스마다 `docs/integrations/<서비스>.md`를 하나 둔다. 실제 어댑터를 쓰기 전에 공식 문서를 읽고 채운다. 기억으로 쓰지 않는다: 문서로 확인하지 못한 값은 `[확인 필요]`로 남기고 소유자에게 묻는다.

서비스 이름과 SDK는 실제 어댑터 파일, 이 폴더의 문서, 환경변수 이름에만 나온다.

## 문서에 적을 것

1. **확인한 날짜와 문서 주소** — 값마다 출처 주소와 확인한 날을 붙인다. 공식 예시를 옮겼으면 그렇게 표시하고, 필드 목록만 보고 만든 예시와 추론은 따로 표시한다.
2. **계정·키 이름** — 필요한 계정, 승인·심사, 환경변수 이름. 값은 적지 않는다. 키 이름은 `api/.env.example`에도 넣는다.
3. **테스트 환경** — 스테이징이 붙을 테스트 환경의 주소와 테스트용 계정·카드·번호(공식 문서가 공개한 값만). 운영과 다른 점.
4. **쓰는 API** — 메서드·주소·요청 필드·응답 필드·서명 방식. 응답 견본은 테스트가 `FakeHttpFetch`로 쓴다.
5. **오류와 재시도** — 오류 코드가 `ExternalServiceError`의 어느 종류(`TIMEOUT`, `UNAVAILABLE`, `REJECTED`, `INVALID_RESPONSE`)가 되는지, 다시 보내도 되는 것과 안 되는 것, 같은 요청을 한 번만 처리하는 키(멱등 키)가 있는지.
6. **한도와 요금** — 초당·일간 호출 한도, 건당 요금, 무료 구간. 요금이 드는 호출은 소유자 확인 없이 하지 않는다.
7. **개인정보 국외 이전 여부** — 서버 위치, 보내는 개인정보 항목, 개인정보처리방침에 적을 내용.

## 어댑터를 만들 때 지키는 것

- 밖으로 나가는 HTTP는 주입받은 `HTTP_FETCH`(`api/src/core/integrations/http/http-fetch.ts`)로 한다. 어댑터는 `forService('<서비스>', http)`로 한 번 감싸 시간 초과를 `TIMEOUT`, 네트워크 실패를 `UNAVAILABLE`로 바꾼다. 기본 시간 제한은 10초이고, 결제 승인·취소·지급은 호출에서 `timeoutMs: 30_000`을 준다.
- 응답은 `readJson(서비스, res, guard)`로 읽는다. 4xx는 `REJECTED`, 5xx는 `UNAVAILABLE`, JSON이 아니거나 모양이 다르면 `INVALID_RESPONSE`다. 오류 메시지는 `<서비스> <종류> <상태>`뿐이라 응답 본문·전화번호·토큰이 로그에 남지 않는다.
- 비밀값 키에는 `@RequiredWhenReal('<NAME>_ADAPTER')`를 붙인다. 어댑터가 `real`인데 값이 비면 서버가 시작을 거부한다.
- 테스트는 `api/test/support/fake-http-fetch.ts`의 `FakeHttpFetch`를 `HTTP_FETCH` 대신 넣는다. 규칙이 없는 요청은 던져서 테스트가 실제 서비스로 나가지 않는다.
- 포트마다 `api/test/support/port-contracts/<포트>.contract.ts`의 계약을 가짜 어댑터 spec과 실제 어댑터 spec이 같이 부른다. 실제 어댑터 spec은 그 포트의 Harness를 `FakeHttpFetch`로 구현한다. 계약을 바꿔야 하면 가짜 어댑터와 실제 어댑터가 함께 통과하는지 본다.
