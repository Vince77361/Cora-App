import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { createTestApp, httpOf } from './helpers/create-test-app';

// 설계 7.1의 기본 면책 문구([제안]). 소유자가 최종 문구를 주면 환경 값으로 바꾼다.
const DEFAULT_DISCLAIMER =
  'Cora는 협업을 연결하고 대금을 보관해요. 방문·체험 중 생긴 사고나 손해는 가게와 크리에이터가 직접 해결해야 해요. 자세한 내용은 이용약관을 확인해 주세요.';

describe('app config', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  it('serves the reward ranges and fee rates without a token', async () => {
    const res = await request(httpOf(app)).get('/config').expect(200);
    expect(res.headers['cache-control']).toBe('max-age=60');
    expect(res.body).toEqual({
      reward: {
        viewRate: { min: 1000, max: 5000, step: 500, default: 2000 },
        clickRate: { min: 50, max: 1000, step: 50, default: 200 },
        perViewCap: { min: 10000, max: 300000, step: 10000, default: 60000 },
        fixedCash: {
          maxByCommissioner: { store: 1000000 },
          step: 10000,
          presets: [0, 30000, 50000, 100000],
        },
        voucher: {
          defaultName: '식사권',
          defaultValue: 40000,
          defaultPeople: 2,
          maxPeople: 10,
          minValue: 1000,
          maxValue: 1000000,
        },
        usageRightsDefault: 'STORE_REPOST_3M',
        countingDays: 7,
      },
      feeRates: { storeOffer: 10, bid: 10 },
      deliveryConfirmationEnabled: true,
      notices: { collaborationDisclaimer: DEFAULT_DISCLAIMER },
      // 개발·시험 기본값(TERMS_VERSION·PRIVACY_VERSION을 비우면 dev-1, REQUIRE_AGE_14는 켜짐).
      termsVersion: 'dev-1',
      privacyVersion: 'dev-1',
      requireAge14: true,
      // 환경에 MIN_APP_VERSION·스토어 주소가 없으면 강제 업데이트도 단추도 없다.
      minAppVersion: null,
      storeUrls: { ios: null, android: null },
    });
  });

  it('serves only the store offer and bid fee rates and the store cash cap', async () => {
    const res = await request(httpOf(app)).get('/config').expect(200);
    const body = res.body as {
      feeRates: Record<string, number>;
      reward: { fixedCash: { maxByCommissioner: Record<string, number> } };
    };
    expect(Object.keys(body.feeRates).sort()).toEqual(['bid', 'storeOffer']);
    const caps = body.reward.fixedCash.maxByCommissioner;
    expect(Object.keys(caps)).toEqual(['store']);
    expect(caps.store).toBe(1000000);
  });

  // 환경 값을 config.get 한 곳에서만 바꿔 끼운다(다른 키는 그대로 읽는다).
  const withDisclaimerSetting = async (value: unknown): Promise<string> => {
    const config = app.get(ConfigService);
    const read = config.get.bind(config);
    jest
      .spyOn(config, 'get')
      .mockImplementation((key: string) =>
        key === 'COLLAB_DISCLAIMER_TEXT' ? value : read(key),
      );
    try {
      const res = await request(httpOf(app)).get('/config').expect(200);
      return (res.body as { notices: { collaborationDisclaimer: string } })
        .notices.collaborationDisclaimer;
    } finally {
      jest.restoreAllMocks();
    }
  };

  it('serves the default collaboration disclaimer when none is configured', async () => {
    const res = await request(httpOf(app)).get('/config').expect(200);
    expect(
      (res.body as { notices: { collaborationDisclaimer: string } }).notices
        .collaborationDisclaimer,
    ).toBe(DEFAULT_DISCLAIMER);
    // 비었거나 공백뿐이거나 읽지 못해도 앱에 빈 줄을 보내지 않는다.
    expect(await withDisclaimerSetting(undefined)).toBe(DEFAULT_DISCLAIMER);
    expect(await withDisclaimerSetting('')).toBe(DEFAULT_DISCLAIMER);
    expect(await withDisclaimerSetting('   ')).toBe(DEFAULT_DISCLAIMER);
  });

  it('serves the configured collaboration disclaimer', async () => {
    expect(
      await withDisclaimerSetting(
        '  Cora는 연결만 해요. 사고는 당사자가 해결해요.  ',
      ),
    ).toBe('Cora는 연결만 해요. 사고는 당사자가 해결해요.');
  });

  it('tells the app whether delivery confirmation is enabled', async () => {
    const on = await request(httpOf(app)).get('/config').expect(200);
    expect(
      (on.body as { deliveryConfirmationEnabled: boolean })
        .deliveryConfirmationEnabled,
    ).toBe(true);

    const config = app.get(ConfigService);
    const read = config.get.bind(config);
    jest
      .spyOn(config, 'get')
      .mockImplementation((key: string) =>
        key === 'DELIVERY_CONFIRMATION_ENABLED' ? false : read(key),
      );
    try {
      const off = await request(httpOf(app)).get('/config').expect(200);
      expect(
        (off.body as { deliveryConfirmationEnabled: boolean })
          .deliveryConfirmationEnabled,
      ).toBe(false);
    } finally {
      jest.restoreAllMocks();
    }
  });

  // 환경 값을 config.get 한 곳에서만 바꿔 끼운다(여러 키를 한 번에).
  const withSettings = async (
    values: Record<string, unknown>,
  ): Promise<{
    minAppVersion: string | null;
    storeUrls: { ios: string | null; android: string | null };
  }> => {
    const config = app.get(ConfigService);
    const read = config.get.bind(config);
    jest
      .spyOn(config, 'get')
      .mockImplementation((key: string) =>
        key in values ? values[key] : read(key),
      );
    try {
      const res = await request(httpOf(app)).get('/config').expect(200);
      return res.body as {
        minAppVersion: string | null;
        storeUrls: { ios: string | null; android: string | null };
      };
    } finally {
      jest.restoreAllMocks();
    }
  };

  it('tells the app the minimum supported version and the store urls', async () => {
    const body = await withSettings({
      MIN_APP_VERSION: '1.2.0',
      APP_STORE_URL: 'https://apps.apple.com/kr/app/cora/id0000000000',
      PLAY_STORE_URL: ' https://play.google.com/store/apps/details?id=kr.cora ',
    });
    expect(body.minAppVersion).toBe('1.2.0');
    expect(body.storeUrls).toEqual({
      ios: 'https://apps.apple.com/kr/app/cora/id0000000000',
      android: 'https://play.google.com/store/apps/details?id=kr.cora',
    });
  });

  it('sends null instead of an empty string when the version or a store url is blank', async () => {
    const body = await withSettings({
      MIN_APP_VERSION: '',
      APP_STORE_URL: '   ',
      PLAY_STORE_URL: undefined,
    });
    expect(body.minAppVersion).toBeNull();
    expect(body.storeUrls).toEqual({ ios: null, android: null });
  });

  it('lists the config in the OpenAPI document', async () => {
    const res = await request(httpOf(app)).get('/docs-json').expect(200);
    const body = res.body as {
      paths: Record<string, { get?: { operationId?: string } }>;
    };
    expect(body.paths['/config'].get?.operationId).toBe('getAppConfig');
  });
});
