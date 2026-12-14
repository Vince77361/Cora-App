import { createHmac, randomBytes } from 'crypto';
import { isRobotUserAgent } from './bot-user-agents';

// 추적 링크 code: 추측할 수 없는 base62 10자.
export const TRACKING_CODE_LENGTH = 10;
const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const CODE_PATTERN = /^[0-9A-Za-z]{10}$/;
// 256을 62로 나눈 나머지가 앞쪽 글자에 몰리지 않게, 248(= 62 × 4) 이상인 바이트는 버린다.
const UNBIASED_BELOW = 248;

export function newTrackingCode(): string {
  let code = '';
  while (code.length < TRACKING_CODE_LENGTH) {
    for (const byte of randomBytes(TRACKING_CODE_LENGTH * 2)) {
      if (byte >= UNBIASED_BELOW) continue;
      code += BASE62[byte % 62];
      if (code.length === TRACKING_CODE_LENGTH) break;
    }
  }
  return code;
}

// 모양이 맞지 않는 값은 DB를 찾아보지 않고 "없는 링크"로 본다.
export function isTrackingCode(value: string): boolean {
  return CODE_PATTERN.test(value);
}

// 같은 기기의 같은 날 클릭을 알아보는 지문. HMAC(HMAC(서버 키, 날짜), IP + '\n' + User-Agent)의 hex다.
// 날마다 다른 비밀을 서버 키와 날짜로 만들어 쓰므로 Redis에 비밀을 둘 필요가 없고, 다른 날의 지문끼리는 이어 붙일 수 없다.
// IP·User-Agent 원문은 이 함수 안에서만 쓰고 밖으로 내보내지 않는다.
export function fingerprintOf(
  key: string,
  day: string,
  ip: string,
  userAgent: string,
): string {
  const dailySecret = createHmac('sha256', key).update(day).digest();
  return createHmac('sha256', dailySecret)
    .update(`${ip}\n${userAgent}`)
    .digest('hex');
}

export type CountInput = {
  method: string;
  userAgent: string | null;
  now: Date;
  // 제출 시각부터 countingEndsAt까지. 제출 전이면 null.
  window: { start: Date; end: Date } | null;
  // 클릭을 세는 단계(COUNTING)인가. 멈춤·환급·정산 뒤는 false다.
  stageCounts: boolean;
};

// 세는 조건을 모두 만족해야 true다. 같은 기기의 같은 날 첫 클릭인지는 DB 유일 제약이 따로 가른다.
// 독자는 세는지와 상관없이 늘 가게로 간다(302).
export function shouldCount(input: CountInput): boolean {
  if (input.method.toUpperCase() !== 'GET') return false;
  const ua = input.userAgent?.trim() ?? '';
  if (ua === '' || isRobotUserAgent(ua)) return false;
  if (!input.stageCounts || input.window === null) return false;
  const t = input.now.getTime();
  return t >= input.window.start.getTime() && t < input.window.end.getTime();
}

// 눌렀을 때 보내도 되는 곳은 네이버 지도·플레이스뿐이다. 주소는 우리가 DB 데이터로만 만들지만(요청 값이 들어가지 않는다),
// 만든 뒤 DB 값이 잘못 바뀌어도 열린 리다이렉트가 되지 않도록 한 번 더 막는다.
const DESTINATION_HOSTS: readonly string[] = [
  'm.place.naver.com',
  'map.naver.com',
];

export function isAllowedDestination(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.username === '' &&
      parsed.password === '' &&
      DESTINATION_HOSTS.includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}

// 플레이스 ID는 숫자뿐이다. 그 밖의 문자가 주소 경로에 섞이지 않게 숫자일 때만 쓴다.
export function isPlaceId(value: string): boolean {
  return /^\d{1,20}$/.test(value);
}

// 요청 수 제한 키에 IP 원문을 쓰지 않도록 키로 한 번 섞는다. 날짜를 넣지 않아 분 단위 창 안에서는 같은 값이다.
// scope: 'count'는 세는 후보의 분당 60회, 'any'는 모든 요청의 분당 600회로 서로 다른 상자를 쓴다.
export function rateKeyOf(
  key: string,
  ip: string,
  scope: 'count' | 'any',
): string {
  return `tracking-${scope}:${createHmac('sha256', key)
    .update(`rate-${scope}\n${ip}`)
    .digest('hex')
    .slice(0, 32)}`;
}
