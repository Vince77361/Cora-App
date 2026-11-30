import { Prisma, PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import { config } from 'dotenv';
import {
  AdvertiserMergeCounts,
  formatAdvertiserMergeReport,
  MONEY_HELD_BRAND_STAGES,
} from '../seed/lib/advertiser-merge-check';
import { assertCheckLedgerTarget } from '../seed/lib/check-ledger-target';
import { readDevProjectRef } from '../seed/lib/dev-target';
import { SeedError } from '../seed/lib/supabase-admin';
import { JOB_QUEUE_NAME } from '../src/core/jobs/bullmq-job-scheduler';
import { RETIRED_JOB_NAMES } from '../src/core/jobs/job-names';
import { redisConnectionFromUrl } from '../src/core/jobs/redis-connection';

// 광고주 통합(브랜드 걷어내기) 전에 남은 브랜드 데이터와 큐의 옛 작업을 센다(읽기만 한다). 설계 6.1.1 1번.
//   개발 DB(public): yarn check:advertiser-merge
//   테스트 스키마: node scripts/with-test-db.js check:advertiser-merge
// api/.env를 읽는다. 값은 출력하지 않는다. 계정 전화번호·이름은 읽지도 않는다.
config({ quiet: true });

// 서버도 개발 환경에서 REDIS_URL이 비면 이 주소를 쓴다(env.ts의 DEV_DEFAULT_REDIS_URL). 같은 큐를 보려고 맞춘다.
const DEV_DEFAULT_REDIS_URL = 'redis://127.0.0.1:6379';
// BullMQ 연결은 끊기면 명령을 무한히 기다리므로, Redis가 꺼져 있으면 점검이 멈추지 않고 실패하게 한다.
const REDIS_TIMEOUT_MS = 10_000;

type CountRow = { n: number };
type KeyCountRow = { key: string; n: number };

// 돈이 보관 중인 브랜드 협업 조건. 별칭 c의 collaborations 행에 쓴다.
const stages = [...MONEY_HELD_BRAND_STAGES];
const moneyHeld = Prisma.sql`c.kind = 'BRAND_CONTRACT' AND c.deleted_at IS NULL
  AND (c.stage::text = ANY(${stages}::text[])
    OR (c.stage = 'HALTED' AND c.stage_before_halt::text = ANY(${stages}::text[])))`;
// 살아 있는 브랜드 협업 전체. 지급은 정산 때(SETTLED) 생기므로 보관 중 조건으로 좁히면 남은 송금을 놓친다.
const liveBrand = Prisma.sql`c.kind = 'BRAND_CONTRACT' AND c.deleted_at IS NULL`;
// 브랜드 쪽 결정의 기본 조건(설계 6.1.1 3번의 캠페인 조건). 별칭 sd의 swipe_decisions 행에 쓴다.
const campaignDecision = Prisma.sql`(sd.target_kind = 'CAMPAIGN' OR sd.campaign_id IS NOT NULL)`;

function toRecord(rows: KeyCountRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of [...rows].sort((a, b) => a.key.localeCompare(b.key))) {
    out[row.key] = Number(row.n);
  }
  return out;
}

async function one(prisma: PrismaClient, query: Prisma.Sql): Promise<number> {
  const rows = await prisma.$queryRaw<CountRow[]>(query);
  return Number(rows[0].n);
}

async function readDb(
  prisma: PrismaClient,
): Promise<Omit<AdvertiserMergeCounts, 'queuedRetiredJobs'>> {
  const brandUsers = await one(
    prisma,
    Prisma.sql`SELECT count(*)::int AS n FROM users u
      WHERE u.role = 'BRAND' OR EXISTS (SELECT 1 FROM brand_profiles bp WHERE bp.user_id = u.id)`,
  );
  const brandProfileUsersByRole = toRecord(
    await prisma.$queryRaw<KeyCountRow[]>`
      SELECT COALESCE(u.role::text, 'NULL') AS key, count(*)::int AS n
      FROM users u
      WHERE EXISTS (SELECT 1 FROM brand_profiles bp WHERE bp.user_id = u.id)
      GROUP BY 1`,
  );
  const brandCollaborationsByStage = toRecord(
    await prisma.$queryRaw<KeyCountRow[]>`
      SELECT stage::text AS key, count(*)::int AS n
      FROM collaborations
      WHERE kind = 'BRAND_CONTRACT' AND deleted_at IS NULL
      GROUP BY 1`,
  );
  const moneyHeldBrandCollaborationIds = (
    await prisma.$queryRaw<{ id: string }[]>`
      SELECT c.id::text AS id FROM collaborations c WHERE ${moneyHeld} ORDER BY c.id`
  ).map((row) => row.id);
  // 실패(FAILED)한 지급·환급은 운영 명령이 다시 보내므로 끝나지 않은 것으로 센다.
  const pendingBrandPayouts = await one(
    prisma,
    Prisma.sql`SELECT count(*)::int AS n FROM payouts p
      JOIN collaborations c ON c.id = p.collaboration_id
      WHERE ${liveBrand} AND p.deleted_at IS NULL AND p.status <> 'DONE'`,
  );
  const pendingBrandRefunds = await one(
    prisma,
    Prisma.sql`SELECT count(*)::int AS n FROM refunds r
      JOIN collaborations c ON c.id = r.collaboration_id
      WHERE ${liveBrand} AND r.deleted_at IS NULL AND r.status <> 'DONE'`,
  );
  const liveCampaigns = await one(
    prisma,
    Prisma.sql`SELECT count(*)::int AS n FROM campaigns WHERE deleted_at IS NULL`,
  );
  const liveBrandProfiles = await one(
    prisma,
    Prisma.sql`SELECT count(*)::int AS n FROM brand_profiles WHERE deleted_at IS NULL`,
  );
  const brandSwipeDecisions = await one(
    prisma,
    Prisma.sql`SELECT count(*)::int AS n FROM swipe_decisions sd
      WHERE sd.deleted_at IS NULL AND ${campaignDecision}`,
  );
  const actorOnlyBrandSwipeDecisionsByRole = toRecord(
    await prisma.$queryRaw<KeyCountRow[]>`
      SELECT COALESCE(u.role::text, 'NULL') AS key, count(*)::int AS n
      FROM swipe_decisions sd
      JOIN users u ON u.id = sd.actor_id
      WHERE sd.deleted_at IS NULL AND NOT ${campaignDecision}
        AND EXISTS (SELECT 1 FROM brand_profiles bp WHERE bp.user_id = sd.actor_id)
      GROUP BY 1`,
  );
  const brandDailyRecommendations = await one(
    prisma,
    Prisma.sql`SELECT count(*)::int AS n FROM daily_recommendations
      WHERE deleted_at IS NULL AND scope = 'BRAND'`,
  );
  return {
    brandUsers,
    brandProfileUsersByRole,
    brandCollaborationsByStage,
    moneyHeldBrandCollaborationIds,
    pendingBrandPayouts,
    pendingBrandRefunds,
    liveCampaigns,
    liveBrandProfiles,
    brandSwipeDecisions,
    actorOnlyBrandSwipeDecisionsByRole,
    brandDailyRecommendations,
  };
}

function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SeedError(message)), REDIS_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function readQueue(): Promise<Record<string, number>> {
  const queue = new Queue(JOB_QUEUE_NAME, {
    connection: redisConnectionFromUrl(
      process.env.REDIS_URL || DEV_DEFAULT_REDIS_URL,
    ),
  });
  // 연결 오류 메시지에는 주소가 들어갈 수 있어 출력하지 않는다. 실패는 아래 시간 제한이 알린다.
  queue.on('error', () => undefined);
  try {
    const jobs = await withTimeout(
      queue.getJobs(['delayed', 'waiting', 'active'], 0, -1),
      'Redis에 연결하지 못했어요. REDIS_URL과 Redis 실행 상태를 확인해 주세요.',
    );
    const out: Record<string, number> = {};
    for (const name of RETIRED_JOB_NAMES) out[name] = 0;
    for (const job of jobs) {
      if (Object.hasOwn(out, job.name)) out[job.name] += 1;
    }
    return out;
  } finally {
    // 닫기가 걸려도 점검 결과는 이미 나왔으므로 기다리지 않고 끝낸다.
    await withTimeout(queue.close(), 'Redis 연결을 닫지 못했어요.').catch(
      () => undefined,
    );
  }
}

async function main(): Promise<number> {
  const { NODE_ENV, SUPABASE_URL, DATABASE_URL, CORA_TEST_DB } = process.env;
  // DB에 닿기 전에 개발·테스트 DB가 맞는지부터 확인한다.
  assertCheckLedgerTarget({
    nodeEnv: NODE_ENV,
    supabaseUrl: SUPABASE_URL,
    devProjectRef: readDevProjectRef(),
    databaseUrl: DATABASE_URL,
    testDbFlag: CORA_TEST_DB,
  });
  const prisma = new PrismaClient({ errorFormat: 'minimal' });
  try {
    await prisma.$connect();
    const db = await readDb(prisma);
    const queuedRetiredJobs = await readQueue();
    for (const line of formatAdvertiserMergeReport({
      ...db,
      queuedRetiredJobs,
    })) {
      console.log(line);
    }
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    // 사용자에게 보여줘도 되는 메시지만 출력한다. 그 밖의 오류는 종류만 알린다.
    if (error instanceof SeedError) {
      console.error(error.message);
    } else {
      const name = error instanceof Error ? error.name : 'UnknownError';
      console.error(`광고주 통합 사전 점검이 실패했어요. (${name})`);
    }
    process.exit(1);
  },
);
