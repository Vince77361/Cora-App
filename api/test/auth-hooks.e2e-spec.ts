import { INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { computeHookSignature } from '../src/core/auth-hooks/hook-signature';
import { SmsPort } from '../src/core/integrations/sms/sms.port';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { FakeClock } from './support/fake-clock';
import { FakeSmsPort } from './support/fake-sms.port';

// setup-env.ts가 SEND_SMS_HOOK_SECRET에 넣은 값(실제 비밀이 아니다).
const SECRET = `v1,whsec_${Buffer.alloc(32, 3).toString('base64')}`;
const PATH = '/auth-hooks/send-sms';
const PHONE = '+821000000001';
const OTP = '123456';
// Supabase가 보내는 본문(필드 순서·공백이 JSON.stringify와 다를 수 있다).
const BODY = `{"user":{"id":"00000000-0000-4000-8000-000000000001","phone":"${PHONE}","app_metadata":{"provider":"phone"}},"sms":{"otp":"${OTP}"}}`;

const codeOf = (res: { body: unknown }) =>
  (res.body as { error: { code: string } }).error.code;

describe('auth hooks: send sms', () => {
  let app: INestApplication;
  let clock: FakeClock;
  let sms: FakeSmsPort;

  beforeEach(async () => {
    app = await createTestApp();
    clock = app.get<FakeClock>(Clock);
    sms = app.get<FakeSmsPort>(SmsPort);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  const seconds = () => Math.floor(clock.now().getTime() / 1000);

  // 본문 바이트를 그대로 서명해 보낸다. contentType을 바꿔 원문 경로를 시험한다.
  function post(
    body: string,
    opts: {
      id?: string;
      timestamp?: number;
      secret?: string;
      signature?: string;
      contentType?: string;
    } = {},
  ) {
    const id = opts.id ?? 'msg-1';
    const timestamp = String(opts.timestamp ?? seconds());
    const signature =
      opts.signature ??
      computeHookSignature(opts.secret ?? SECRET, id, timestamp, body) ??
      '';
    return request(httpOf(app))
      .post(PATH)
      .set('Content-Type', opts.contentType ?? 'application/json')
      .set('webhook-id', id)
      .set('webhook-timestamp', timestamp)
      .set('webhook-signature', signature)
      .send(body);
  }

  it('sends the code through SmsPort for a valid hook signature', async () => {
    const res = await post(BODY).expect(200);

    // Supabase는 200에 application/json과 유효한 JSON 본문을 요구한다.
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({});
    expect(sms.sent).toEqual([
      { phoneE164: PHONE, text: `[Cora] 인증번호 ${OTP}` },
    ]);
  });

  it('verifies the signature over the exact raw bytes, not the parsed JSON', async () => {
    // 공백·키 순서가 JSON.stringify와 다른 원문. 파싱한 뒤 다시 직렬화해 검증하면 이 서명은 맞지 않는다.
    const spaced = `{ "sms" : { "otp" : "${OTP}" } ,\n  "user" : { "phone" : "${PHONE}" } }`;
    expect(JSON.stringify(JSON.parse(spaced))).not.toBe(spaced);
    await post(spaced).expect(200);
    expect(sms.sent).toHaveLength(1);

    // 같은 서명을 다시 직렬화한 본문(같은 내용, 다른 바이트)에 붙이면 거절된다.
    const id = 'msg-2';
    const timestamp = String(seconds());
    const signedForSpaced = computeHookSignature(
      SECRET,
      id,
      timestamp,
      spaced,
    ) as string;
    await post(JSON.stringify(JSON.parse(spaced)), {
      id,
      signature: signedForSpaced,
    }).expect(401);
    expect(sms.sent).toHaveLength(1);
  });

  it('answers a bad signature with 401 even when the content type is not JSON', async () => {
    // 훅 경로는 415보다 서명 검사가 먼저다(RAW_BODY_PATHS).
    const res = await post(BODY, {
      contentType: 'text/plain',
      signature: 'v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    }).expect(401);
    expect(codeOf(res)).toBe('WEBHOOK_REJECTED');
    expect(sms.sent).toHaveLength(0);
  });

  it('rejects a hook with a bad signature or a timestamp older than five minutes', async () => {
    const other = `v1,whsec_${Buffer.alloc(32, 9).toString('base64')}`;
    const cases = [
      post(BODY, { secret: other }),
      post(BODY, { signature: '' }),
      post(BODY, { timestamp: seconds() - 301 }),
      post(BODY, { timestamp: seconds() + 301 }),
    ];
    for (const attempt of cases) {
      const res = await attempt.expect(401);
      expect(codeOf(res)).toBe('WEBHOOK_REJECTED');
    }
    // 헤더가 아예 없는 요청도 같다.
    await request(httpOf(app))
      .post(PATH)
      .set('Content-Type', 'application/json')
      .send(BODY)
      .expect(401);
    // 다섯 가지 모두 문자는 나가지 않았다.
    expect(sms.sent).toHaveLength(0);

    // 오차 안(5분 전)이면 통과한다.
    await post(BODY, { timestamp: seconds() - 300 }).expect(200);
    expect(sms.sent).toHaveLength(1);
  });

  it('rejects every request when the hook secret is not configured', async () => {
    await app.close();
    const saved = process.env.SEND_SMS_HOOK_SECRET;
    process.env.SEND_SMS_HOOK_SECRET = '';
    try {
      app = await createTestApp();
      clock = app.get<FakeClock>(Clock);
      sms = app.get<FakeSmsPort>(SmsPort);
      // 비밀값이 비면 서명을 확인할 수 없다. 서명 없음이나 빈 키로 만든 서명이 통과하면 안 된다.
      await post(BODY, { secret: 'v1,whsec_AAAA' }).expect(401);
      await post(BODY, { signature: '' }).expect(401);
      expect(sms.sent).toHaveLength(0);
    } finally {
      process.env.SEND_SMS_HOOK_SECRET = saved;
    }
  });

  it('answers a signed body of the wrong shape with 400 and sends nothing', async () => {
    const bad = [
      '{"user":{"phone":"+821000000001"},"sms":{"otp":"12345"}}',
      '{"user":{},"sms":{"otp":"123456"}}',
      '{"sms":{"otp":"123456"}}',
      // 한국 010 번호가 아니면 보내지 않는다(해외 문자 요금을 노린 호출 방어).
      '{"user":{"phone":"+14155550100"},"sms":{"otp":"123456"}}',
    ];
    for (const body of bad) {
      const res = await post(body).expect(400);
      expect(codeOf(res)).toBe('VALIDATION_FAILED');
    }
    expect(sms.sent).toHaveLength(0);
  });

  it('turns a failing sms provider into a server error', async () => {
    sms.fail = true;
    const res = await post(BODY).expect(500);
    expect(codeOf(res)).toBe('INTERNAL');
    expect(JSON.stringify(res.body)).not.toContain(OTP);
  });

  it('is not part of the public API document', async () => {
    const docs = await request(httpOf(app)).get('/docs-json');
    // createTestApp의 env는 NODE_ENV=test라 문서가 열린다.
    expect(docs.status).toBe(200);
    expect(
      JSON.stringify((docs.body as { paths: unknown }).paths),
    ).not.toContain('auth-hooks');
  });

  it('never logs the phone number or the code', async () => {
    const lines: string[] = [];
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((m: unknown) => {
        lines.push(typeof m === 'string' ? m : JSON.stringify(m));
      });
    }

    await post(BODY).expect(200);
    await post(BODY, { signature: '' }).expect(401);
    await post(
      '{"user":{"phone":"+14155550100"},"sms":{"otp":"654321"}}',
    ).expect(400);
    sms.fail = true;
    await post(BODY).expect(500);

    const all = lines.join('\n');
    // 거절 사건은 남지만(보안 로그) 번호·인증번호는 어디에도 없다.
    expect(all).toContain('WEBHOOK_REJECTED');
    for (const secret of [
      PHONE,
      '821000000001',
      OTP,
      '654321',
      '14155550100',
    ]) {
      expect(all).not.toContain(secret);
    }
  });
});
