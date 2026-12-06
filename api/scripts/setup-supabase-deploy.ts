import { createInterface } from 'node:readline/promises';
import { readDevProjectRef } from '../seed/lib/dev-target';
import {
  assertDeployTarget,
  confirmProduction,
  parseDeployArgs,
  readDeployProjectRef,
} from '../seed/lib/deploy-target';
import { ensureAllBuckets } from '../seed/lib/ensure-buckets';
import { SeedError } from '../seed/lib/supabase-admin';
import { SupabaseStorageAdapter } from '../src/core/integrations/storage/supabase-storage.adapter';

// 스테이징·운영 Supabase 프로젝트에 Storage 버킷을 만든다. 여러 번 돌려도 안전하다.
//
// 개발 진입점(setup-supabase.ts)과 달리 환경 파일 로더를 쓰지 않는다. 로더를 쓰면 api 폴더의 개발용
// 환경 파일 값이 들어와 다른 프로젝트의 주소와 키를 조용히 덮을 수 있기 때문이다. SUPABASE_URL과
// SUPABASE_SERVICE_ROLE_KEY는 실행하는 사람이 그 환경의 값을 셸에 직접 넣은 것만 받는다.
// 값은 코드에서 출력하지 않는다.
//
// 실행은 매번 소유자 확인을 받고 한다(docs/launch/supabase-projects.md 3장).
async function main(): Promise<void> {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  const args = parseDeployArgs(process.argv.slice(2));
  // 키가 비었는지보다 먼저, 환경 이름·프로젝트 ref·주소가 모두 같은 프로젝트인지부터 확인한다.
  const env = assertDeployTarget({
    deployEnv: args.env,
    projectRefArg: args.projectRef,
    supabaseUrl: SUPABASE_URL,
    deployProjects: readDeployProjectRef(),
    devProjectRef: readDevProjectRef(),
  });
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new SeedError(
      '셸에 SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY를 그 환경의 값으로 넣고 다시 실행해 주세요.',
    );
  }
  // 운영은 쓰기 직전에 한 번 더 막는다. 위 검사를 모두 통과한 뒤에만 묻는다.
  if (env === 'production') {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      await confirmProduction({
        ref: args.projectRef ?? '',
        isTTY: Boolean(process.stdin.isTTY && process.stdout.isTTY),
        ask: (prompt) => rl.question(prompt),
      });
    } finally {
      rl.close();
    }
  }
  const storage = new SupabaseStorageAdapter(
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
  );
  await ensureAllBuckets(storage, {
    info: (m) => console.log(m),
    warn: (m) => console.warn(m),
  });
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    // 사용자에게 보여줘도 되는 메시지만 출력한다. 그 밖의 오류는 종류만 알리고 자세한 값은 숨긴다.
    if (error instanceof SeedError) {
      console.error(error.message);
    } else {
      const name = error instanceof Error ? error.name : 'UnknownError';
      console.error(`Storage 설정이 실패했어요. (${name})`);
    }
    process.exit(1);
  },
);
