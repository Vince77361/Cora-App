import { evaluateAuthSettings, parseCheckEnv } from './auth-settings-rules';

// 배포 직후 Supabase 프로젝트의 공개 인증 설정을 확인한다. 비밀값이 필요 없다:
// 공개 키(publishable key)와 공개 엔드포인트만 쓴다. dotenv를 쓰지 않으므로 값은 명령에서 넘긴다.
// 문제 목록만 출력하고, 있으면 종료 코드 1이다. 키·응답 본문은 출력하지 않는다.
const TIMEOUT_MS = 10_000;

async function getJson(
  url: string,
  headers: Record<string, string>,
): Promise<unknown> {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function main(): Promise<void> {
  const parsed = parseCheckEnv(process.env);
  if (!parsed.ok) {
    for (const p of parsed.problems) console.error(p);
    process.exitCode = 1;
    return;
  }
  const { baseUrl, publishableKey, expect } = parsed.config;
  // 공개 키는 JWT가 아니라서 Authorization이 아닌 apikey 헤더로만 보낸다.
  const headers = { apikey: publishableKey };
  let settings: unknown;
  let jwks: unknown;
  try {
    [settings, jwks] = await Promise.all([
      getJson(`${baseUrl}/auth/v1/settings`, headers),
      getJson(`${baseUrl}/auth/v1/.well-known/jwks.json`, headers),
    ]);
  } catch (e) {
    // 주소에 키가 섞일 일은 없지만, 오류 이름과 상태만 남긴다.
    const detail =
      e instanceof Error && /^HTTP \d{3}$/.test(e.message)
        ? e.message
        : (e as Error).name;
    console.error(`설정을 가져오지 못했어요: ${detail}`);
    process.exitCode = 1;
    return;
  }
  const { ok, problems } = evaluateAuthSettings(settings, jwks, expect);
  if (ok) {
    console.log('인증 설정이 기대와 같아요.');
    return;
  }
  for (const p of problems) console.error(p);
  process.exitCode = 1;
}

void main();
