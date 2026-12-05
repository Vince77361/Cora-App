import { createHmac, timingSafeEqual } from 'crypto';

// Meta(인스타그램·스레드) 앱이 보내는 서명된 요청(`signed_request`)을 검증한다. 데이터 삭제·연결 해제
// 콜백이 "정말 Meta가 보낸 것인가"를 믿는 유일한 근거라, 서명이 맞지 않으면 아무것도 돌려주지 않는다.
// 모양: `{서명}.{payload}`, 둘 다 base64url. 서명은 payload 문자열(디코딩 전 그대로)의 HMAC-SHA256이다.
// 순수 함수다: 시각이나 DB를 모른다.

// 정상 요청은 수백 자다. 서명 계산 전에 터무니없이 긴 입력을 잘라 낸다.
const MAX_LENGTH = 4096;
// `=` 패딩을 일부러 받지 않는다: Meta는 패딩 없는 base64url로 보내므로 패딩이 붙은 값은 다른 곳에서 만든 값이다.
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export interface MetaSignedRequest {
  userId: string;
  issuedAt: number | null;
}

export function parseMetaSignedRequest(
  raw: string,
  appSecret: string,
): MetaSignedRequest | null {
  // 빈 시크릿으로도 서명은 만들어지므로, 시크릿이 없을 때 위조가 통과하지 않게 먼저 거절한다.
  if (typeof appSecret !== 'string' || appSecret.length === 0) return null;
  if (typeof raw !== 'string' || raw.length > MAX_LENGTH) return null;
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [signature, payload] = parts;
  if (!BASE64URL.test(signature) || !BASE64URL.test(payload)) return null;

  // 같은 인코딩의 문자열 바이트끼리 상수 시간으로 비교한다(길이가 다르면 비교 전에 거절).
  const expected = Buffer.from(
    createHmac('sha256', appSecret).update(payload).digest('base64url'),
    'utf8',
  );
  const actual = Buffer.from(signature, 'utf8');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }

  let data: unknown;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return null;
  }
  const {
    algorithm,
    user_id: userId,
    issued_at: issuedAt,
  } = data as Record<string, unknown>;
  if (
    typeof algorithm !== 'string' ||
    algorithm.toUpperCase() !== 'HMAC-SHA256'
  ) {
    return null;
  }
  if (typeof userId !== 'string' || userId.length === 0) return null;
  return {
    userId,
    issuedAt:
      typeof issuedAt === 'number' && Number.isFinite(issuedAt)
        ? issuedAt
        : null,
  };
}
