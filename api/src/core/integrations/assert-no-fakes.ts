import type { Env } from '../config/env';

// 운영 서버가 가짜 연동으로 뜨지 않게 listen 전에 막는다. 스테이징은 소유자가 ALLOW_FAKE_ADAPTERS에 적은 키만 가짜를 허용한다.
// 이름이 _ADAPTER로 끝나는 키를 전부 검사한다. 새 연동은 Env에 키만 추가하면 자동으로 걸린다.
// 돌려주는 값은 허용 목록 덕에 가짜로 뜨는 어댑터 키 이름이다(시작 때 한 줄 경고용). 값·비밀은 싣지 않는다.
export function assertNoFakesInProduction(env: Env): string[] {
  // DEPLOY_ENV가 있으면 NODE_ENV와 무관하게 검사한다. NODE_ENV가 production이 아닌 채 배포 환경으로 뜨는 실수(loadEnv가 먼저 막지만
  // 다른 진입점·시험에서 Env가 직접 들어와도)가 검사를 통째로 건너뛰지 않게 한다.
  if (env.NODE_ENV !== 'production' && !env.DEPLOY_ENV) return [];
  // 스테이징과 운영은 둘 다 NODE_ENV=production이다. 어느 쪽인지 모르는 채로는 가짜 허용 여부를 정할 수 없어 뜨지 않는다.
  if (env.DEPLOY_ENV !== 'staging' && env.DEPLOY_ENV !== 'production') {
    throw new Error(
      'NODE_ENV=production이면 DEPLOY_ENV(staging 또는 production)를 적어야 해요.',
    );
  }
  const allowed = env.ALLOW_FAKE_ADAPTERS ?? [];
  // 값이 loadEnv를 거치지 않고 들어와도(시험·다른 진입점) 운영에서는 허용 목록 자체를 받지 않는다.
  if (allowed.length > 0 && env.DEPLOY_ENV !== 'staging') {
    throw new Error(
      '운영(DEPLOY_ENV=production)에서는 ALLOW_FAKE_ADAPTERS가 비어 있어야 해요.',
    );
  }
  const adapters = Object.entries(env as unknown as Record<string, unknown>)
    .filter(([key]) => key.endsWith('_ADAPTER'))
    .map(([key, value]) => ({ key, fake: value === 'fake' }));
  // 오타가 "허용 안 됨"으로 숨지 않게, 어댑터 키가 아닌 이름은 시작을 거부한다.
  const unrecognized = allowed.filter(
    (name) => !adapters.some((a) => a.key === name),
  );
  if (unrecognized.length > 0) {
    throw new Error(
      `ALLOW_FAKE_ADAPTERS에 알 수 없는 어댑터 키가 있어요: ${unrecognized.join(', ')}`,
    );
  }
  const fakes = adapters.filter((a) => a.fake).map((a) => a.key);
  const refused = fakes.filter((key) => !allowed.includes(key));
  if (refused.length > 0) {
    throw new Error(
      `운영 환경에서 가짜 연동을 쓸 수 없어요: ${refused.join(', ')}`,
    );
  }
  return fakes;
}
