// Supabase 프로젝트의 공개 인증 설정이 기대한 상태인지 판단하는 순수 함수들.
// 네트워크를 쓰지 않는다: 배포 직후 점검 스크립트(check-auth-settings.ts)가 응답을 받아 넘긴다.
// 응답 모양이 예상과 달라도 던지지 않고 문제로 돌려준다(점검이 죽으면 문제를 놓친다).

export interface AuthExpectation {
  emailEnabled: boolean;
  phone: boolean;
  kakao: boolean;
}

export interface AuthEvaluation {
  ok: boolean;
  problems: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkProvider(
  external: Record<string, unknown>,
  key: 'email' | 'phone' | 'kakao',
  label: string,
  expected: boolean,
  problems: string[],
): void {
  const actual = external[key];
  if (typeof actual !== 'boolean') {
    problems.push(`설정 응답에 ${key} 제공자 값이 없어요.`);
  } else if (actual !== expected) {
    problems.push(
      `${label} 로그인이 ${actual ? '켜' : '꺼'}져 있어요. 기대: ${expected ? '켬' : '끔'}.`,
    );
  }
}

// ES256(P-256) 서명 키인지. 공개 JWK에 alg가 빠져 있을 수 있어 EC P-256 키도 인정한다.
function isEs256Key(key: unknown): boolean {
  if (!isRecord(key)) return false;
  if (key.alg !== undefined) return key.alg === 'ES256';
  return key.kty === 'EC' && key.crv === 'P-256';
}

export function evaluateAuthSettings(
  settings: unknown,
  jwks: unknown,
  expect: AuthExpectation,
): AuthEvaluation {
  const problems: string[] = [];

  if (!isRecord(settings) || !isRecord(settings.external)) {
    problems.push('설정 응답에서 external 항목을 읽지 못했어요.');
  } else {
    const { external } = settings;
    checkProvider(external, 'email', '이메일', expect.emailEnabled, problems);
    checkProvider(external, 'phone', '휴대폰', expect.phone, problems);
    checkProvider(external, 'kakao', '카카오', expect.kakao, problems);
    // 익명 가입 필드는 응답에 있을 때만 본다(없는 버전이 있다).
    if ('anonymous_users' in external) {
      const anonymous = external.anonymous_users;
      if (typeof anonymous !== 'boolean') {
        problems.push('익명 로그인 값을 읽지 못했어요.');
      } else if (anonymous) {
        problems.push('익명 로그인이 켜져 있어요. 꺼야 해요.');
      }
    }
  }

  const keys = isRecord(jwks) && Array.isArray(jwks.keys) ? jwks.keys : [];
  if (!keys.some(isEs256Key)) {
    problems.push(
      '토큰 서명 공개 키(JWKS)에 ES256 키가 없어요. 비대칭 서명 키로 바꿔야 해요.',
    );
  }

  return { ok: problems.length === 0, problems };
}

export interface CheckConfig {
  baseUrl: string;
  publishableKey: string;
  expect: AuthExpectation;
}

export type ParsedCheckEnv =
  { ok: true; config: CheckConfig } | { ok: false; problems: string[] };

const EXPECT_BY_NAME: Record<string, AuthExpectation> = {
  // 개발은 가짜 로그인이 이메일을 쓴다.
  dev: { emailEnabled: true, phone: false, kakao: false },
  // 스테이징·운영은 출시 상태: 이메일 끔, 휴대폰·카카오 켬.
  staging: { emailEnabled: false, phone: true, kakao: true },
  prod: { emailEnabled: false, phone: true, kakao: true },
};

function parseBool(raw: string | undefined): boolean | undefined {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return undefined;
}

// 환경변수 이름만 보고한다. 값(키, 주소)은 오류 문구에 넣지 않는다.
export function parseCheckEnv(
  env: Record<string, string | undefined>,
): ParsedCheckEnv {
  const problems: string[] = [];

  let baseUrl = '';
  const rawUrl = env.CHECK_SUPABASE_URL?.trim();
  if (!rawUrl) {
    problems.push('CHECK_SUPABASE_URL 값이 필요해요.');
  } else {
    try {
      const url = new URL(rawUrl);
      if (url.protocol !== 'https:') throw new Error('not https');
      baseUrl = url.origin;
    } catch {
      problems.push('CHECK_SUPABASE_URL은 https 주소여야 해요.');
    }
  }

  const publishableKey = env.CHECK_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  if (!publishableKey) {
    problems.push('CHECK_SUPABASE_PUBLISHABLE_KEY 값이 필요해요.');
  }

  const base = EXPECT_BY_NAME[env.CHECK_EXPECT ?? ''];
  if (!base) {
    problems.push('CHECK_EXPECT는 dev, staging, prod 중 하나여야 해요.');
  }

  // 제공자를 하나씩 켜는 동안 쓰는 덮어쓰기.
  const overrides: Partial<AuthExpectation> = {};
  for (const [name, field] of [
    ['CHECK_EXPECT_PHONE', 'phone'],
    ['CHECK_EXPECT_KAKAO', 'kakao'],
  ] as const) {
    const raw = env[name];
    if (raw === undefined || raw === '') continue;
    const parsed = parseBool(raw);
    if (parsed === undefined)
      problems.push(`${name}은 true 또는 false여야 해요.`);
    else overrides[field] = parsed;
  }

  if (problems.length > 0 || !base) return { ok: false, problems };
  return {
    ok: true,
    config: { baseUrl, publishableKey, expect: { ...base, ...overrides } },
  };
}
