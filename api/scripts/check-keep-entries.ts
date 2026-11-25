import { PrismaClient } from '@prisma/client';
import { config } from 'dotenv';
import { assertCheckLedgerTarget } from '../seed/lib/check-ledger-target';
import { readDevProjectRef } from '../seed/lib/dev-target';
import {
  compareKeepEntries,
  KeepCheckCollaboration,
} from '../seed/lib/keep-entries-check';
import { SeedError } from '../seed/lib/supabase-admin';

// 끝난 협업마다 규칙(keepEntriesFor)이 내놓는 보관함 줄과 실제 keep_entries를 비교한다(읽기만 한다).
//   테스트 스키마: node scripts/with-test-db.js check:keep-entries
//   개발 DB(public): yarn check:keep-entries
//   --legacy-before=<ISO 시각>: 이 시각 전에 마지막으로 바뀐 협업이 줄이 하나도 없으면 "옛 협업(백필 없음)"으로 건너뛴다.
//     기본값은 보관함 줄을 만든 커밋(Task 7, 7d7a298)의 시각이다. 옛 협업은 백필하지 않는다(M6).
// api/.env를 읽는다. 값은 출력하지 않는다.
config({ quiet: true });

const DEFAULT_LEGACY_BEFORE = '2026-11-22T23:25:15+09:00';

function legacyBefore(): Date {
  const arg = process.argv.find((a) => a.startsWith('--legacy-before='));
  const date = new Date(
    arg ? arg.slice('--legacy-before='.length) : DEFAULT_LEGACY_BEFORE,
  );
  if (Number.isNaN(date.getTime())) {
    throw new SeedError('--legacy-before 값이 올바른 시각이 아니에요.');
  }
  return date;
}

async function main(): Promise<number> {
  const cutoff = legacyBefore();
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
    // 끝난 단계이거나 줄이 있는 협업(삭제되지 않은 것). 서비스도 삭제된 협업에는 줄을 만들지 않는다.
    const rows = await prisma.collaboration.findMany({
      where: {
        deletedAt: null,
        OR: [
          { stage: { in: ['SETTLED', 'DROPPED', 'CANCELLED', 'REFUNDED'] } },
          { keepEntries: { some: {} } },
        ],
      },
      select: {
        id: true,
        kind: true,
        stage: true,
        fundedAt: true,
        commissionerId: true,
        creatorId: true,
        dropReason: true,
        droppedById: true,
        stageBeforeHalt: true,
        updatedAt: true,
        match: { select: { id: true } },
        deliveryConfirmation: { select: { status: true, deletedAt: true } },
        keepEntries: {
          select: {
            ownerId: true,
            counterpartId: true,
            kind: true,
            dropReason: true,
          },
        },
      },
      orderBy: { id: 'asc' },
    });
    const collaborations: KeepCheckCollaboration[] = rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      stage: row.stage,
      fundedAt: row.fundedAt,
      commissionerId: row.commissionerId,
      creatorId: row.creatorId,
      dropReason: row.dropReason,
      droppedById: row.droppedById,
      stageBeforeHalt: row.stageBeforeHalt,
      deliveryStatus: row.deliveryConfirmation?.deletedAt
        ? null
        : (row.deliveryConfirmation?.status ?? null),
      hasMatch: row.match !== null,
      updatedAt: row.updatedAt,
      entries: row.keepEntries,
    }));
    const { checked, skippedLegacy, problems } = compareKeepEntries(
      collaborations,
      cutoff,
    );
    const skipNote =
      skippedLegacy.length > 0
        ? `건너뜀 ${skippedLegacy.length}건 (옛 협업, 백필 없음: ${cutoff.toISOString()} 전에 끝나 줄이 없는 협업)`
        : null;
    if (problems.length === 0) {
      console.log(`모든 끝난 협업의 보관함 줄이 맞습니다 (${checked}건)`);
      if (skipNote) console.log(skipNote);
      return 0;
    }
    console.error(
      `보관함 줄이 맞지 않는 곳이 ${problems.length}개예요 (맞춰 본 협업 ${checked}건).`,
    );
    for (const problem of problems) console.error(`  ${problem}`);
    if (skipNote) console.error(skipNote);
    return 1;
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
      console.error(`보관함 줄 점검이 실패했어요. (${name})`);
    }
    process.exit(1);
  },
);
