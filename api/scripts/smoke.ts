// 배포 직후 확인(smoke). 쓰는 법: yarn smoke --base <서버 주소>
// 통과하면 종료 코드 0, 하나라도 어긋나면 1이다(배포 워크플로가 이 코드로 이전 판으로 되돌릴지 정한다).
//
// 확인하는 것: GET /health 200, GET /config 200, GET /docs 404(운영은 문서 경로를 만들지 않는다),
// x-powered-by 헤더 없음, X-Request-Id 헤더 있음. 그리고 환경변수가 주어지면 Supabase 테스트 번호로 토큰을 받아 GET /me 200.
//
// 비밀값 규칙: dotenv를 쓰지 않는다(.env를 읽지 않는다). 테스트 번호·인증번호·공개 키는 환경변수로만 받고,
// 출력에는 확인 이름과 통과·실패, 상태 코드만 남긴다. 토큰, 번호, 인증번호, 응답 본문은 어디에도 출력하지 않는다.

export const SMOKE_TIMEOUT_MS = 10_000;
const ME_CHECK_NAME = 'GET /me 200 with a test number';

export interface SmokeMeOptions {
  // Supabase 프로젝트 주소(그 환경의 것). 토큰을 받는 데만 쓴다.
  supabaseUrl: string;
  // 공개 키(publishable key). 서비스 역할 키가 아니다.
  publishableKey: string;
  // Supabase에 등록한 테스트 번호(E.164, 예: +821000000001)와 그 고정 인증번호.
  phone: string;
  otp: string;
}

export interface SmokeOptions {
  base: string;
  me?: SmokeMeOptions;
  timeoutMs?: number;
}

export interface SmokeCheck {
  name: string;
  ok: boolean;
  // 건너뛴 확인(통과로 셈하되 줄에는 "건너뜀"으로 남긴다).
  skipped?: boolean;
  // 상태 코드나 오류 이름처럼 비밀이 아닌 짧은 설명만.
  detail?: string;
}

export interface SmokeResult {
  ok: boolean;
  checks: SmokeCheck[];
}

type Fetched =
  | { kind: 'response'; status: number; headers: Headers }
  | { kind: 'error'; reason: string };

// 오류는 이름만 남긴다(메시지에 주소나 값이 섞일 수 있다).
function errorName(e: unknown): string {
  return e instanceof Error ? e.name : 'UnknownError';
}

async function request(
  url: string,
  timeoutMs: number,
  init: RequestInit = {},
): Promise<Fetched & { json?: () => Promise<unknown> }> {
  try {
    const res = await fetch(url, {
      ...init,
      // 리다이렉트를 따라가지 않는다: /docs → /docs/ 같은 3xx를 따라가 200으로 보이면 404 확인이 속는다.
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return {
      kind: 'response',
      status: res.status,
      headers: res.headers,
      json: () => res.json() as Promise<unknown>,
    };
  } catch (e) {
    return { kind: 'error', reason: errorName(e) };
  }
}

function describe(f: Fetched): string {
  return f.kind === 'response' ? `상태 ${f.status}` : `요청 실패: ${f.reason}`;
}

function statusCheck(name: string, f: Fetched, expected: number): SmokeCheck {
  const ok = f.kind === 'response' && f.status === expected;
  return { name, ok, ...(ok ? {} : { detail: describe(f) }) };
}

// Supabase 테스트 번호로 토큰을 받아 /me를 부른다. 어느 단계가 틀렸는지는 단계 이름과 상태만 남긴다.
async function checkMe(
  base: string,
  me: SmokeMeOptions,
  timeoutMs: number,
): Promise<SmokeCheck> {
  const json = (body: unknown): RequestInit => ({
    method: 'POST',
    headers: {
      apikey: me.publishableKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const authBase = `${me.supabaseUrl.replace(/\/+$/, '')}/auth/v1`;
  // 테스트 번호는 문자를 보내지 않는다(고정 인증번호). 그래도 verify 전에 otp 요청이 있어야 한다.
  const otp = await request(
    `${authBase}/otp`,
    timeoutMs,
    json({ phone: me.phone, create_user: true }),
  );
  if (otp.kind !== 'response' || otp.status !== 200) {
    return {
      name: ME_CHECK_NAME,
      ok: false,
      detail: `인증번호 요청 단계: ${describe(otp)}`,
    };
  }
  const verify = await request(
    `${authBase}/verify`,
    timeoutMs,
    json({ type: 'sms', phone: me.phone, token: me.otp }),
  );
  if (verify.kind !== 'response' || verify.status !== 200 || !verify.json) {
    return {
      name: ME_CHECK_NAME,
      ok: false,
      detail: `인증번호 확인 단계: ${describe(verify)}`,
    };
  }
  let token: unknown;
  try {
    token = ((await verify.json()) as { access_token?: unknown }).access_token;
  } catch {
    token = undefined;
  }
  if (typeof token !== 'string' || token === '') {
    return {
      name: ME_CHECK_NAME,
      ok: false,
      detail: '인증번호 확인 단계: 응답에 토큰이 없어요',
    };
  }
  const res = await request(`${base}/me`, timeoutMs, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return statusCheck(ME_CHECK_NAME, res, 200);
}

export async function runSmoke(options: SmokeOptions): Promise<SmokeResult> {
  const { base, me } = options;
  const timeoutMs = options.timeoutMs ?? SMOKE_TIMEOUT_MS;
  const checks: SmokeCheck[] = [];

  const health = await request(`${base}/health`, timeoutMs);
  checks.push(statusCheck('GET /health 200', health, 200));
  checks.push(
    statusCheck(
      'GET /config 200',
      await request(`${base}/config`, timeoutMs),
      200,
    ),
  );
  checks.push(
    statusCheck('GET /docs 404', await request(`${base}/docs`, timeoutMs), 404),
  );

  // 헤더는 /health 응답에서 본다(응답을 받지 못했으면 확인할 수 없으므로 실패).
  if (health.kind === 'response') {
    const exposed = health.headers.has('x-powered-by');
    checks.push({
      name: 'no x-powered-by header',
      ok: !exposed,
      ...(exposed ? { detail: '헤더가 노출돼요' } : {}),
    });
    const hasId = health.headers.has('x-request-id');
    checks.push({
      name: 'X-Request-Id header present',
      ok: hasId,
      ...(hasId ? {} : { detail: '헤더가 없어요' }),
    });
  } else {
    for (const name of [
      'no x-powered-by header',
      'X-Request-Id header present',
    ]) {
      checks.push({ name, ok: false, detail: describe(health) });
    }
  }

  if (me) {
    checks.push(await checkMe(base, me, timeoutMs));
  } else {
    checks.push({
      name: ME_CHECK_NAME,
      ok: true,
      skipped: true,
      detail: 'SMOKE_* 환경변수가 없어요(스테이징 Supabase 설정 뒤에 켠다)',
    });
  }

  return { ok: checks.every((c) => c.ok), checks };
}

export type ParsedSmokeArgs =
  { ok: true; options: SmokeOptions } | { ok: false; error: string };

const ME_ENV_KEYS = [
  'SMOKE_SUPABASE_URL',
  'SMOKE_SUPABASE_PUBLISHABLE_KEY',
  'SMOKE_TEST_PHONE',
  'SMOKE_TEST_OTP',
] as const;

// 오류 문장에는 값을 넣지 않는다(키 이름만).
export function parseSmokeArgs(
  argv: readonly string[],
  env: Record<string, string | undefined>,
): ParsedSmokeArgs {
  let rawBase: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base') rawBase = argv[++i];
    else if (arg.startsWith('--base=')) rawBase = arg.slice('--base='.length);
  }
  if (!rawBase) {
    return { ok: false, error: '사용법: yarn smoke --base <서버 주소>' };
  }
  let base: string;
  try {
    const url = new URL(rawBase);
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      throw new Error();
    base = rawBase.replace(/\/+$/, '');
  } catch {
    return {
      ok: false,
      error: '--base는 http:// 또는 https://로 시작하는 주소여야 해요.',
    };
  }

  const value = (key: (typeof ME_ENV_KEYS)[number]) => env[key] || undefined;
  const present = ME_ENV_KEYS.filter((k) => value(k));
  if (present.length === 0) return { ok: true, options: { base } };
  // 일부만 있으면 오타로 /me 확인이 조용히 빠지는 것이므로 실패시킨다.
  if (present.length !== ME_ENV_KEYS.length) {
    const missing = ME_ENV_KEYS.filter((k) => !value(k));
    return {
      ok: false,
      error: `/me 확인 환경변수가 일부만 있어요. 빠진 것: ${missing.join(', ')}`,
    };
  }
  const phone = value('SMOKE_TEST_PHONE')!;
  const otp = value('SMOKE_TEST_OTP')!;
  if (!/^\+\d{8,15}$/.test(phone)) {
    return {
      ok: false,
      error: 'SMOKE_TEST_PHONE은 +82로 시작하는 E.164 형식이어야 해요.',
    };
  }
  if (!/^\d{6}$/.test(otp)) {
    return { ok: false, error: 'SMOKE_TEST_OTP는 6자리 숫자여야 해요.' };
  }
  let supabaseUrl: string;
  try {
    supabaseUrl = new URL(value('SMOKE_SUPABASE_URL')!).toString();
  } catch {
    return { ok: false, error: 'SMOKE_SUPABASE_URL이 올바른 주소가 아니에요.' };
  }
  return {
    ok: true,
    options: {
      base,
      me: {
        supabaseUrl,
        publishableKey: value('SMOKE_SUPABASE_PUBLISHABLE_KEY')!,
        phone,
        otp,
      },
    },
  };
}

// 종료 코드를 돌려준다(0 통과, 1 실패 또는 잘못된 사용). log는 한 줄씩 받는다.
export async function runSmokeCli(
  argv: readonly string[],
  env: Record<string, string | undefined>,
  log: (line: string) => void = (line) => console.log(line),
): Promise<number> {
  const parsed = parseSmokeArgs(argv, env);
  if (!parsed.ok) {
    log(parsed.error);
    return 1;
  }
  const result = await runSmoke(parsed.options);
  for (const check of result.checks) {
    const label = check.skipped ? '건너뜀' : check.ok ? '통과' : '실패';
    log(`${label}  ${check.name}${check.detail ? ` (${check.detail})` : ''}`);
  }
  const failed = result.checks.filter((c) => !c.ok).length;
  log(failed === 0 ? '스모크 확인 통과' : `스모크 확인 실패: ${failed}개`);
  return failed === 0 ? 0 : 1;
}

if (require.main === module) {
  runSmokeCli(process.argv.slice(2), process.env).then(
    (code) => {
      process.exitCode = code;
    },
    (e: unknown) => {
      console.error(`스모크 확인이 오류로 멈췄어요: ${errorName(e)}`);
      process.exitCode = 1;
    },
  );
}
