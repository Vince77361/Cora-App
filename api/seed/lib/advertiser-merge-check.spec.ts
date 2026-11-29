import {
  AdvertiserMergeCounts,
  formatAdvertiserMergeReport,
} from './advertiser-merge-check';

function counts(
  overrides: Partial<AdvertiserMergeCounts> = {},
): AdvertiserMergeCounts {
  return {
    brandUsers: 1,
    brandProfileUsersByRole: { CREATOR: 1 },
    brandCollaborationsByStage: { SETTLED: 2, DROPPED: 1 },
    moneyHeldBrandCollaborationIds: [],
    pendingBrandPayouts: 0,
    pendingBrandRefunds: 0,
    liveCampaigns: 3,
    liveBrandProfiles: 1,
    brandSwipeDecisions: 4,
    actorOnlyBrandSwipeDecisionsByRole: { CREATOR: 2 },
    brandDailyRecommendations: 5,
    queuedRetiredJobs: { 'brand-halt-check': 0, 'draft-due-reminder': 1 },
    ...overrides,
  };
}

describe('formatAdvertiserMergeReport', () => {
  it('reports that Task 2 can be skipped when no brand collaboration holds money', () => {
    const lines = formatAdvertiserMergeReport(counts());
    expect(lines[lines.length - 1]).toBe('Task 2 건너뜀');
  });

  it('lists every money-held brand collaboration id, including halted ones', () => {
    const held = '11111111-1111-4111-8111-111111111111';
    const halted = '22222222-2222-4222-8222-222222222222';
    const lines = formatAdvertiserMergeReport(
      counts({
        brandCollaborationsByStage: { CONTRACTED: 1, HALTED: 1 },
        moneyHeldBrandCollaborationIds: [held, halted],
      }),
    );
    expect(lines[lines.length - 1]).toBe('Task 2 필요: 2건');
    expect(lines.some((line) => line.includes(held))).toBe(true);
    expect(lines.some((line) => line.includes(halted))).toBe(true);
  });

  it('prints counts only and never prints account phone numbers', () => {
    const output = formatAdvertiserMergeReport(
      counts({ moneyHeldBrandCollaborationIds: ['c-1'] }),
    ).join('\n');
    expect(output).not.toContain('010-');
    expect(output).toContain('옛 브랜드 계정: 1명');
  });

  it('reports unfinished payouts and refunds as belonging to every live brand collaboration', () => {
    const lines = formatAdvertiserMergeReport(
      counts({ pendingBrandPayouts: 2, pendingBrandRefunds: 1 }),
    );
    expect(lines).toContain(
      '살아 있는 브랜드 협업의 끝나지 않은 지급: 2건, 환급: 1건',
    );
  });
});
