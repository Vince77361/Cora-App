// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 before-advertiser-merge에 있다.
import {
  CollaborationStage,
  ProductionGuide,
  RevisionScope,
} from '@prisma/client';
import { guideEditAllowed } from '../production-rules';
import { ProductionGuideModel } from './dto/production-guide.model';

type Role = ProductionGuideModel['myRole'];

export interface GuideViewInput {
  collaborationId: string;
  title: string;
  termsVersion: number;
  role: Role;
  stage: CollaborationStage;
  revisionScope: RevisionScope;
  row: ProductionGuide | null;
  // 행이 없을 때(브랜드가 먼저 읽을 때) 보여 줄 두 열. 행이 있으면 저장된 열을 쓴다.
  fresh: { brandDecides: string[]; creatorDecides: string[] };
  hasSubmittedDraft: boolean;
}

function same(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// 브랜드가 지금 방향 수정을 요청할 수 있는가. 수정 범위가 "기획안 기준 1회"이고, 검토 요청을 받아 GUIDED이고,
// 한 번도 요청한 적이 없고, 제출된 초안이 아직 없을 때만이다.
export function revisionRequestAllowed(
  scope: RevisionScope,
  stage: CollaborationStage,
  row: ProductionGuide | null,
  hasSubmittedDraft: boolean,
): boolean {
  return (
    scope === 'GUIDE_1' &&
    stage === 'GUIDED' &&
    row !== null &&
    row.shareCount === 1 &&
    row.revisionRequestedAt === null &&
    !hasSubmittedDraft
  );
}

// 응답 모양은 여기 한 곳에서 만든다. 브랜드 쪽 값은 사본(sharedScenes)에서만 읽어 작업본이 새지 않게 한다.
export function toGuideModel(input: GuideViewInput): ProductionGuideModel {
  const { row, role } = input;
  const isCreator = role === 'CREATOR';
  const scenes = isCreator
    ? (row?.scenes ?? [])
    : row?.sharedAt
      ? row.sharedScenes
      : [];
  return {
    collaborationId: input.collaborationId,
    termsVersion: row?.termsVersion ?? input.termsVersion,
    title: input.title,
    myRole: role,
    brandDecides: row?.brandDecides ?? input.fresh.brandDecides,
    creatorDecides: row?.creatorDecides ?? input.fresh.creatorDecides,
    scenes,
    draftSavedAt: isCreator ? (row?.draftSavedAt?.toISOString() ?? null) : null,
    sharedAt: row?.sharedAt?.toISOString() ?? null,
    hasUnsharedChanges: isCreator
      ? !same(row?.scenes ?? [], row?.sharedScenes ?? [])
      : false,
    revisionRequested: row?.revisionRequestedAt != null,
    canEdit:
      isCreator &&
      guideEditAllowed(
        {
          shareCount: row?.shareCount ?? 0,
          revisionRequestedAt: row?.revisionRequestedAt ?? null,
        },
        input.stage,
      ),
    canRequestRevision:
      !isCreator &&
      revisionRequestAllowed(
        input.revisionScope,
        input.stage,
        row,
        input.hasSubmittedDraft,
      ),
  };
}
