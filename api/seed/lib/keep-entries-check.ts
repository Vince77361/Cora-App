import {
  CollaborationKind,
  CollaborationStage,
  DeliveryStatus,
  DropReason,
  KeepDropReason,
  KeepKind,
} from '@prisma/client';
import { isEndStage } from '../../src/common/collaboration-end';
import { keepEntriesFor, KeepEntryPlan } from '../../src/keep/keep-rules';

// 끝난 협업마다 규칙(keepEntriesFor)이 내놓는 줄과 실제 keep_entries를 맞춰 보는 순수 함수. DB를 모른다.
// 규칙을 다시 쓰지 않고 서비스가 쓰는 keepEntriesFor를 그대로 부른다.

export interface KeepCheckEntry {
  ownerId: string;
  counterpartId: string;
  kind: KeepKind;
  dropReason: KeepDropReason | null;
}

export interface KeepCheckCollaboration {
  id: string;
  kind: CollaborationKind;
  stage: CollaborationStage;
  fundedAt: Date | null;
  commissionerId: string;
  creatorId: string;
  dropReason: DropReason | null;
  droppedById: string | null;
  stageBeforeHalt: CollaborationStage | null;
  // 납품 확인 행의 상태(없으면 null). 가게 오퍼 환급의 보관함 사유(R19)를 가른다.
  deliveryStatus: DeliveryStatus | null;
  // 매칭(matches) 행이 있는가. 그만두기는 stageBeforeHalt를 남기지 않아서, 매칭이 없으면 문의(INQUIRY)에서 그만둔 것으로 본다.
  hasMatch: boolean;
  updatedAt: Date;
  entries: KeepCheckEntry[];
}

export interface KeepCheckResult {
  // 줄을 맞춰 본 끝난 협업 수(건너뛴 것은 뺀다).
  checked: number;
  // 보관함이 생기기 전에 끝나 백필이 없는 협업(줄이 하나도 없고 기준 시각 전에 마지막으로 바뀐 것)의 id.
  skippedLegacy: string[];
  problems: string[];
}

const label = (e: {
  kind: KeepKind;
  dropReason: KeepDropReason | null;
}): string => `${e.kind}${e.dropReason ? `/${e.dropReason}` : ''}`;

// 서비스는 onEnded 때 직전 단계를 알려 주지만 나중에는 알 수 없다. 브랜드 계약의 그만두기는 매칭 행으로 가린다.
function stageBeforeOf(c: KeepCheckCollaboration): CollaborationStage | null {
  if (c.stageBeforeHalt) return c.stageBeforeHalt;
  if (c.kind === 'BRAND_CONTRACT' && c.stage === 'DROPPED') {
    return c.hasMatch ? 'MATCHED' : 'INQUIRY';
  }
  return null;
}

export function compareKeepEntries(
  collaborations: KeepCheckCollaboration[],
  legacyBefore: Date,
): KeepCheckResult {
  const result: KeepCheckResult = {
    checked: 0,
    skippedLegacy: [],
    problems: [],
  };
  for (const c of collaborations) {
    if (!isEndStage(c.kind, c.stage)) {
      for (const entry of c.entries) {
        result.problems.push(
          `협업 ${c.id}: 끝나지 않은 협업(${c.stage})에 줄이 있어요 (소유자 ${entry.ownerId}, ${label(entry)}).`,
        );
      }
      continue;
    }
    const expected: KeepEntryPlan[] = keepEntriesFor({
      kind: c.kind,
      stage: c.stage,
      fundedAt: c.fundedAt,
      commissionerId: c.commissionerId,
      creatorId: c.creatorId,
      dropReason: c.dropReason,
      droppedById: c.droppedById,
      stageBeforeHalt: stageBeforeOf(c),
      deliveryStatus: c.deliveryStatus,
    });
    // 줄이 하나도 없는데 규칙은 줄을 기대하고, 기준 시각 전에 마지막으로 바뀐 협업은 옛 협업이다(백필 없음).
    if (
      c.entries.length === 0 &&
      expected.length > 0 &&
      c.updatedAt < legacyBefore
    ) {
      result.skippedLegacy.push(c.id);
      continue;
    }
    result.checked += 1;
    const actualByOwner = new Map(c.entries.map((e) => [e.ownerId, e]));
    const expectedByOwner = new Map(expected.map((e) => [e.ownerId, e]));
    for (const want of expected) {
      const got = actualByOwner.get(want.ownerId);
      if (!got) {
        result.problems.push(
          `협업 ${c.id}: 빠진 줄 (소유자 ${want.ownerId}, 기대 ${label(want)}).`,
        );
        continue;
      }
      if (got.kind !== want.kind) {
        result.problems.push(
          `협업 ${c.id}: 줄 종류가 달라요 (소유자 ${want.ownerId}, 기대 ${want.kind}, 실제 ${got.kind}).`,
        );
      }
      if (got.dropReason !== want.dropReason) {
        result.problems.push(
          `협업 ${c.id}: 무산 사유가 달라요 (소유자 ${want.ownerId}, 기대 ${want.dropReason ?? '없음'}, 실제 ${got.dropReason ?? '없음'}).`,
        );
      }
      if (got.counterpartId !== want.counterpartId) {
        result.problems.push(
          `협업 ${c.id}: 상대가 달라요 (소유자 ${want.ownerId}, 기대 ${want.counterpartId}, 실제 ${got.counterpartId}).`,
        );
      }
    }
    for (const got of c.entries) {
      if (!expectedByOwner.has(got.ownerId)) {
        result.problems.push(
          `협업 ${c.id}: 남는 줄 (소유자 ${got.ownerId}, 실제 ${label(got)}).`,
        );
      }
    }
  }
  return result;
}
