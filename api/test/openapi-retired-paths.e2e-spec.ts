import { INestApplication } from '@nestjs/common';
import { buildOpenApiDocument } from '../src/openapi';
import { createTestApp } from './helpers/create-test-app';

// 광고주 통합(2026-11-26)으로 브랜드 흐름의 끝점을 모두 지웠다. 앱이 이 문서로 클라이언트를 만들므로
// 지운 경로가 문서에 다시 나타나면 앱이 없는 끝점을 부르게 된다. 목록은 2026-11-27 api/openapi.json에서 뽑았다.
const RETIRED_PATHS = [
  '/brands/me',
  '/campaigns',
  '/campaigns/mine/active',
  '/campaigns/{id}',
  '/campaigns/{id}/close',
  '/campaigns/{id}/detail',
  '/collaborations/{id}/terms',
  '/collaborations/{id}/terms/latest',
  '/collaborations/{id}/terms/{version}/confirm',
  '/terms/proposal-inbox',
  '/collaborations/{id}/contract',
  '/collaborations/{id}/contract/brand-consent',
  '/collaborations/{id}/contract/creator-consent',
  '/collaborations/{id}/guide',
  '/collaborations/{id}/guide/review-request',
  '/collaborations/{id}/guide/revision-request',
  '/collaborations/{id}/drafts',
  '/collaborations/{id}/drafts/allow-extra',
  '/drafts/{draftId}',
  '/drafts/{draftId}/ad-disclosure',
  '/drafts/{draftId}/approve',
  '/drafts/{draftId}/comments',
  '/drafts/{draftId}/complete',
  '/drafts/{draftId}/upload-tokens',
  '/collaborations/{id}/drop',
  '/recommendations/creators',
  '/creators/{id}/card',
  '/discovery/interests',
  '/discovery/received-proposals',
  '/discovery/received-proposals/{campaignId}/inquiry',
  '/discovery/compare',
  '/conversations/{id}/request/accept',
  '/conversations/{id}/request/decline',
  // 광고주 AI 초안(콘텐츠 초안). AI 제작 폐기(2026-12-03)로 서버와 앱에서 내렸다(2026-12-06).
  '/stores/me/content-drafts',
  '/stores/me/content-drafts/{kind}/regenerate',
  // 인스타그램 옛 연결 끝점. 3단계(2026-12-12)에서 새 SNS 연결 API(/sns/connections/instagram/*)로 옮겼다.
  // DELETE /instagram/connection도 내렸지만 같은 경로의 GET이 남아 경로 단위인 이 목록에는 넣지 않는다.
  '/instagram/connect',
  '/instagram/connect/complete',
];

// 브랜드 흐름과 이름이 비슷한 가게 오퍼 흐름의 끝점. 지우다가 함께 사라지지 않았는지 본다.
const STORE_OFFER_PATHS = [
  '/recommendations/campaigns',
  '/discovery/store-interests',
  '/creators/{id}/profile',
];

describe('OpenAPI paths after the advertiser merge', () => {
  let app: INestApplication;
  let paths: string[];

  beforeAll(async () => {
    app = await createTestApp();
    paths = Object.keys(buildOpenApiDocument(app).paths);
  });
  afterAll(async () => {
    await app.close();
  });

  it('publishes none of the retired brand paths', () => {
    expect(RETIRED_PATHS.filter((path) => paths.includes(path))).toEqual([]);
  });

  it('still publishes the store offer paths', () => {
    expect(STORE_OFFER_PATHS.filter((path) => !paths.includes(path))).toEqual(
      [],
    );
  });
});
