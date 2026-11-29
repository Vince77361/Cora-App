// 광고주 통합(브랜드 걷어내기) 전에 개발 DB와 작업 큐에 브랜드 데이터가 얼마나 남았는지 보고하는 순수 함수. DB를 모른다.
// 숫자와 협업 id만 출력한다: 공유 개발 DB의 계정 전화번호·이름이 진행 기록에 남지 않게.

// 브랜드 협업에서 돈이 에스크로에 보관된 단계. 이 단계(또는 이 단계에서 멈춘 HALTED)의 협업은
// 브랜드 코드를 지우기 전에 끝내야 장부 불변식이 지켜진다(설계 6.1.1 2번).
export const MONEY_HELD_BRAND_STAGES = [
  'CONTRACTED',
  'GUIDED',
  'REVIEWING',
  'APPROVED',
  'PUBLISHED',
] as const;

export interface AdvertiserMergeCounts {
  // 역할이 BRAND이거나 brand_profiles 행이 있는 서로 다른 계정. 통합 뒤 앱에서 역할을 다시 고른 옛 브랜드 계정도 세려고 프로필로도 찾는다.
  brandUsers: number;
  // brand_profiles 행이 있는 계정의 지금 역할별 수. 역할이 없으면 'NULL'.
  brandProfileUsersByRole: Record<string, number>;
  // 살아 있는 브랜드 협업의 단계별 수.
  brandCollaborationsByStage: Record<string, number>;
  moneyHeldBrandCollaborationIds: string[];
  // 살아 있는 브랜드 협업 전체의 끝나지 않은(DONE이 아닌) 지급·환급. 정산이 끝난 협업에 남은 송금도 보이게 보관 중으로 좁히지 않는다.
  pendingBrandPayouts: number;
  pendingBrandRefunds: number;
  liveCampaigns: number;
  liveBrandProfiles: number;
  // 살아 있는 결정 중 캠페인을 대상으로 하거나 캠페인이 붙은 것.
  brandSwipeDecisions: number;
  // 브랜드 프로필 계정이 남긴 살아 있는 결정 중 위 캠페인 조건에 걸리지 않는 것의 행위자 지금 역할별 수.
  // 통합 마이그레이션이 행위자 조건으로 지울지 판단하는 근거다.
  actorOnlyBrandSwipeDecisionsByRole: Record<string, number>;
  brandDailyRecommendations: number;
  // 처리기를 지울 작업 이름별로 큐에 남은(delayed·waiting·active) 작업 수.
  queuedRetiredJobs: Record<string, number>;
}

function formatRecord(record: Record<string, number>): string {
  const entries = Object.entries(record);
  if (entries.length === 0) return '없음';
  return entries.map(([key, n]) => `${key} ${n}`).join(', ');
}

export function formatAdvertiserMergeReport(
  counts: AdvertiserMergeCounts,
): string[] {
  const held = counts.moneyHeldBrandCollaborationIds;
  return [
    '광고주 통합 사전 점검 (읽기만)',
    `옛 브랜드 계정: ${counts.brandUsers}명 (역할 BRAND 또는 브랜드 프로필 있음)`,
    `  브랜드 프로필 계정의 지금 역할: ${formatRecord(counts.brandProfileUsersByRole)}`,
    `살아 있는 브랜드 협업(단계별): ${formatRecord(counts.brandCollaborationsByStage)}`,
    `살아 있는 브랜드 협업의 끝나지 않은 지급: ${counts.pendingBrandPayouts}건, 환급: ${counts.pendingBrandRefunds}건`,
    `돈이 보관 중인 브랜드 협업: ${held.length}건`,
    ...held.map((id) => `  ${id}`),
    `살아 있는 캠페인: ${counts.liveCampaigns}개`,
    `살아 있는 브랜드 프로필: ${counts.liveBrandProfiles}개`,
    `캠페인 스와이프 결정(살아 있는 것): ${counts.brandSwipeDecisions}건`,
    `  브랜드 프로필 계정의 그 밖의 결정(행위자 지금 역할별): ${formatRecord(counts.actorOnlyBrandSwipeDecisionsByRole)}`,
    `브랜드 오늘 추천(살아 있는 것): ${counts.brandDailyRecommendations}건`,
    `큐에 남은 처리기 지울 작업(delayed·waiting·active): ${formatRecord(counts.queuedRetiredJobs)}`,
    held.length > 0 ? `Task 2 필요: ${held.length}건` : 'Task 2 건너뜀',
  ];
}
