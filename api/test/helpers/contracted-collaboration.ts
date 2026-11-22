import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { httpOf } from './create-test-app';
import { OTHER } from '../support/fake-token-verifier';

// 브랜드 계약 협업을 서로 관심 → 조건 판본 확인 → 계약 동의·결제 승인까지 실제 HTTP 길로 만들어 CONTRACTED로 둔다.
// user-a는 브랜드, user-b는 크리에이터다. 제작·검토 시험(기획 가이드, 초안 검토)이 같은 출발점을 쓴다.
export const authBrand = { Authorization: 'Bearer user-a' };
export const authCreator = { Authorization: 'Bearer user-b' };
export const authStranger = { Authorization: 'Bearer user-c' };

const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
const CAMPAIGN = {
  headline: '나만의 아침 루틴 속 작은 포인트',
  fee: 350000,
  budget: 1000000,
  productProvided: true,
  format: 'REELS',
  startFrom: '2026-11-20',
  trialDays: 'D7',
  mustInclude: ['제품 로고가 보이게'],
  notRequired: ['FACE'],
};
const PRINCIPLES = {
  fields: ['ACCESSORY'],
  blockedIndustries: [] as string[],
  faceOk: true,
  scriptOk: true,
  honestReview: true,
  feeBand: 'W300K',
  trialDays: 'ANY',
};
export const BRAND_NAME = '느린결';
export const CREATOR_NAME = '하루 한 컵';

export interface ContractedOptions {
  // 판본 2의 콘텐츠 제목. 없으면 판본 1의 제목 그대로(캠페인 제목).
  title?: string;
  revisionScope?: 'NONE' | 'GUIDE_1' | 'DRAFT_1' | 'DRAFT_2';
  // 판본 1과 같은 값(7)으로는 새 판본을 낼 수 없어, 기본은 14일로 판본 2를 만들어 합의 버전이 2가 되게 한다.
  payoutDays?: 7 | 14;
  format?: 'REELS' | 'SHORTS' | 'CARD_NEWS' | 'BLOG';
  pieces?: number;
  principles?: Partial<typeof PRINCIPLES>;
}

export interface ContractedCollaboration {
  id: string;
  termsVersion: number;
}

export async function createContractedBrandCollaboration(
  app: Parameters<typeof httpOf>[0],
  prisma: PrismaClient,
  opts: ContractedOptions = {},
): Promise<ContractedCollaboration> {
  const server = httpOf(app);
  const setRole = (auth: Record<string, string>, role: string) =>
    request(server).patch('/me/role').set(auth).send({ role }).expect(200);
  await setRole(authBrand, 'BRAND');
  await request(server)
    .put('/brands/me')
    .set(authBrand)
    .send({
      name: BRAND_NAME,
      tagline: '천천히 쓰는 물건',
      industry: 'ACCESSORY',
    })
    .expect(200);
  const campaign = await request(server)
    .post('/campaigns')
    .set(authBrand)
    .send({ ...CAMPAIGN, ...(opts.format ? { format: opts.format } : {}) })
    .expect(201);
  await setRole(authCreator, 'CREATOR');
  await request(server)
    .put('/creators/me')
    .set(authCreator)
    .send({ displayName: CREATOR_NAME, ...REGION })
    .expect(200);
  await request(server)
    .put('/creators/me/principles')
    .set(authCreator)
    .send({ ...PRINCIPLES, ...opts.principles })
    .expect(200);
  await request(server)
    .put('/discovery/decisions')
    .set(authCreator)
    .send({
      targetKind: 'CAMPAIGN',
      targetId: (campaign.body as { id: string }).id,
      decision: 'LIKE',
      note: '아침 한 컵',
    })
    .expect(200);
  const matched = await request(server)
    .put('/discovery/decisions')
    .set(authBrand)
    .send({ targetKind: 'CREATOR', targetId: OTHER, decision: 'LIKE' })
    .expect(200);
  const id = (matched.body as { collaborationId: string }).collaborationId;

  await request(server)
    .post(`/collaborations/${id}/terms`)
    .set(authBrand)
    .send({
      baseVersion: 1,
      fee: 350000,
      productProvided: true,
      payoutDays: opts.payoutDays ?? 14,
      ...(opts.title ? { title: opts.title } : {}),
      ...(opts.revisionScope ? { revisionScope: opts.revisionScope } : {}),
      ...(opts.pieces ? { pieces: opts.pieces } : {}),
    })
    .expect(201);
  await request(server)
    .post(`/collaborations/${id}/terms/2/confirm`)
    .set(authCreator)
    .expect(200);

  const contract = (
    await request(server)
      .get(`/collaborations/${id}/contract`)
      .set(authCreator)
      .expect(200)
  ).body as { termsVersion: number; myConsentTexts: string[] };
  await request(server)
    .post(`/collaborations/${id}/contract/creator-consent`)
    .set(authCreator)
    .send({
      termsVersion: contract.termsVersion,
      accepted: contract.myConsentTexts,
    })
    .expect(200);
  const brandTexts = (
    (
      await request(server)
        .get(`/collaborations/${id}/contract`)
        .set(authBrand)
        .expect(200)
    ).body as { myConsentTexts: string[] }
  ).myConsentTexts;
  const paid = await request(server)
    .post(`/collaborations/${id}/contract/brand-consent`)
    .set(authBrand)
    .send({
      termsVersion: contract.termsVersion,
      accepted: brandTexts,
      method: 'CARD',
    })
    .expect(201);
  await request(server)
    .post(
      `/dev/fake-payments/${(paid.body as { paymentId: string }).paymentId}/approve`,
    )
    .set(authBrand)
    .send()
    .expect(200);

  const stage = (
    await prisma.collaboration.findUniqueOrThrow({ where: { id } })
  ).stage;
  if (stage !== 'CONTRACTED') {
    throw new Error(`CONTRACTED가 아니라 ${stage}예요.`);
  }
  return { id, termsVersion: contract.termsVersion };
}
