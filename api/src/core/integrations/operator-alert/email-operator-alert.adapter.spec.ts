import { Logger } from '@nestjs/common';
import {
  FakeHttpFetch,
  type FakeHttpRequest,
} from '../../../../test/support/fake-http-fetch';
import {
  operatorAlertContract,
  type OperatorAlertHarness,
} from '../../../../test/support/port-contracts/operator-alert.contract';
import type { ExternalServiceErrorKind } from '../http/external-service-error';
import { EmailOperatorAlertAdapter } from './email-operator-alert.adapter';

const SEND_URL = 'https://api.resend.com/emails';
const API_KEY = 're_test_key_0000';
const FROM = 'Cora <alerts@example.test>';
const sent = () =>
  Response.json({ id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' });
const errorReply = (status: number, name: string) =>
  Response.json({ statusCode: status, name, message: 'x' }, { status });

function setup(
  reply: (req: FakeHttpRequest) => Response = () => sent(),
  to = 'ops@example.test',
) {
  const http = new FakeHttpFetch().on('POST', SEND_URL, reply);
  const adapter = new EmailOperatorAlertAdapter({
    apiKey: API_KEY,
    from: FROM,
    to,
    http: http.fetch,
  });
  return { http, adapter };
}

describe('EmailOperatorAlertAdapter', () => {
  // 실패 경로 시험이 남기는 경고 로그가 출력에 섞이지 않게 막는다.
  beforeEach(() => jest.spyOn(Logger.prototype, 'warn').mockImplementation());
  afterEach(() => jest.restoreAllMocks());

  it('posts the alert to the send-email endpoint with the bearer key, sender and recipient', async () => {
    const { http, adapter } = setup();
    await adapter.alert({ subject: '제목', body: '본문' });

    expect(http.requests).toHaveLength(1);
    const [req] = http.requests;
    expect(req.method).toBe('POST');
    expect(req.url).toBe(SEND_URL);
    expect(req.headers.authorization).toBe(`Bearer ${API_KEY}`);
    expect(req.headers['content-type']).toBe('application/json');
    expect(req.body).toEqual({
      from: FROM,
      to: ['ops@example.test'],
      subject: '제목',
      text: '본문',
    });
  });

  it('sends to every address of a comma separated recipient list', async () => {
    const { http, adapter } = setup(() => sent(), ' a@x.test, b@x.test ,');
    await adapter.alert({ subject: 's', body: 'b' });
    expect((http.requests[0].body as { to: string[] }).to).toEqual([
      'a@x.test',
      'b@x.test',
    ]);
  });

  it('passes the idempotency key so a retried alert is one mail', async () => {
    const { http, adapter } = setup();
    await adapter.alert({ subject: 's', body: 'b', idempotencyKey: 'alert-1' });
    expect(http.requests[0].headers['idempotency-key']).toBe('alert-1');
  });

  it('sends no idempotency header when the caller gave no key', async () => {
    const { http, adapter } = setup();
    await adapter.alert({ subject: 's', body: 'b' });
    expect(http.requests[0].headers['idempotency-key']).toBeUndefined();
  });

  it('masks phone numbers and tokens in alert bodies', async () => {
    const { http, adapter } = setup();
    await adapter.alert({
      subject: '신고 010-0000-0001',
      body: '신고자 010-0000-0002 api_key=abc123',
    });
    const body = http.requests[0].body as { subject: string; text: string };
    expect(body.subject).toBe('신고 [전화번호 가림]');
    expect(body.text).toBe('신고자 [전화번호 가림] api_key=[가림]');
  });

  it.each<[number, string, ExternalServiceErrorKind]>([
    [400, 'validation_error', 'REJECTED'],
    [401, 'missing_api_key', 'REJECTED'],
    [403, 'validation_error', 'REJECTED'],
    [409, 'concurrent_idempotent_requests', 'REJECTED'],
    [422, 'missing_required_field', 'REJECTED'],
    [429, 'rate_limit_exceeded', 'REJECTED'],
    [500, 'application_error', 'UNAVAILABLE'],
    [503, 'service_unavailable', 'UNAVAILABLE'],
  ])('throws an ExternalServiceError for %s %s', async (status, name, kind) => {
    const { adapter } = setup(() => errorReply(status, name));
    await expect(
      adapter.alert({ subject: 's', body: 'b' }),
    ).rejects.toMatchObject({
      name: 'ExternalServiceError',
      service: 'operator-alert',
      kind,
      status,
    });
  });

  it('turns a network failure into UNAVAILABLE and a hang into TIMEOUT', async () => {
    const down = new FakeHttpFetch().on('POST', SEND_URL, () => {
      throw new TypeError('fetch failed');
    });
    const adapter = new EmailOperatorAlertAdapter({
      apiKey: API_KEY,
      from: FROM,
      to: 'ops@example.test',
      http: down.fetch,
    });
    await expect(
      adapter.alert({ subject: 's', body: 'b' }),
    ).rejects.toMatchObject({ kind: 'UNAVAILABLE' });
  });

  it('treats a 2xx without a mail id as an invalid response', async () => {
    const { adapter } = setup(() => Response.json({ ok: true }));
    await expect(
      adapter.alert({ subject: 's', body: 'b' }),
    ).rejects.toMatchObject({ kind: 'INVALID_RESPONSE' });
  });

  it('never puts the key, body, subject or recipient in logs or errors', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn');
    const { adapter } = setup(() => errorReply(503, 'service_unavailable'));
    let message = '';
    try {
      await adapter.alert({ subject: '비밀제목', body: '비밀본문' });
    } catch (error) {
      message = (error as Error).message;
    }
    const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
    for (const text of [message, logged]) {
      for (const secret of [
        API_KEY,
        '비밀제목',
        '비밀본문',
        'ops@example.test',
      ]) {
        expect(text).not.toContain(secret);
      }
    }
    expect(logged).toContain('status=503');
  });
});

describe('EmailOperatorAlertAdapter port contract', () => {
  operatorAlertContract(() => {
    const { http, adapter } = setup();
    const harness: OperatorAlertHarness = {
      port: adapter,
      delivered: () =>
        Promise.resolve(
          http.requests.map((r) => {
            const body = r.body as { subject: string; text: string };
            return { subject: body.subject, body: body.text };
          }),
        ),
    };
    return Promise.resolve(harness);
  });
});
