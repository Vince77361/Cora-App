import { generateKeyPairSync, verify } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { FakeClock } from '../../../../test/support/fake-clock';
import { throwawayServiceAccount } from '../../../../test/support/fcm-service-account';
import {
  FakeHttpFetch,
  type FakeHttpRequest,
} from '../../../../test/support/fake-http-fetch';
import { FakePushDeviceStore } from '../../../../test/support/fake-push-device-store';
import { pushContract } from '../../../../test/support/port-contracts/push.contract';
import { ExternalServiceError } from '../http/external-service-error';
import { FcmPushAdapter } from './fcm-push.adapter';
import { parseFcmServiceAccount } from './fcm-service-account';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL =
  'https://fcm.googleapis.com/v1/projects/cora-test/messages:send';

const accessTokenReply = (value = 'access-1', expiresIn = 3600) =>
  Response.json({
    access_token: value,
    expires_in: expiresIn,
    token_type: 'Bearer',
  });
const sentReply = () =>
  Response.json({ name: 'projects/cora-test/messages/1' });
const errorReply = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const sendRequests = (http: FakeHttpFetch): FakeHttpRequest[] =>
  http.requests.filter((r) => r.url === SEND_URL);
const messageOf = (req: FakeHttpRequest) =>
  (req.body as { message: Record<string, unknown> }).message;
const tokenOf = (req: FakeHttpRequest) => messageOf(req).token as string;

// 서비스 응답을 규칙으로 정한 어댑터. 기본은 액세스 토큰도 발송도 성공한다.
function setup(
  options: {
    send?: (req: FakeHttpRequest) => Response;
    accessToken?: () => Response;
  } = {},
) {
  const { json, publicKey } = throwawayServiceAccount();
  const http = new FakeHttpFetch()
    .on('POST', TOKEN_URL, options.accessToken ?? (() => accessTokenReply()))
    .on('POST', SEND_URL, options.send ?? (() => sentReply()));
  const devices = new FakePushDeviceStore();
  const clock = new FakeClock();
  const adapter = new FcmPushAdapter({
    serviceAccount: parseFcmServiceAccount(json),
    devices,
    http: http.fetch,
    clock,
  });
  return { adapter, http, devices, clock, publicKey };
}

const message = {
  userId: 'user-1',
  title: '새 제안이 왔어요',
  body: '010-0000-0001 협업 문의',
};

describe('FcmPushAdapter', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sends to every device of the user and deletes tokens reported as unregistered', async () => {
    const { adapter, http, devices } = setup({
      // 앱을 지운 기기는 404 UNREGISTERED로 답한다(공식 문서).
      send: (req) =>
        tokenOf(req) === 'token-gone'
          ? errorReply(404, {
              error: {
                code: 404,
                status: 'NOT_FOUND',
                details: [
                  {
                    '@type':
                      'type.googleapis.com/google.firebase.fcm.v1.FcmError',
                    errorCode: 'UNREGISTERED',
                  },
                ],
              },
            })
          : sentReply(),
    });
    devices.add('user-1', 'token-live-1');
    const gone = devices.add('user-1', 'token-gone');
    devices.add('user-1', 'token-live-2', 'IOS');
    devices.add('user-2', 'token-other-user');

    await adapter.send(message);

    expect(sendRequests(http).map(tokenOf).sort()).toEqual([
      'token-gone',
      'token-live-1',
      'token-live-2',
    ]);
    expect(devices.removed).toEqual([gone.id]);
    // 지운 기기에는 다음 발송부터 나가지 않는다.
    await adapter.send(message);
    expect(sendRequests(http).map(tokenOf).sort()).toEqual([
      'token-gone',
      'token-live-1',
      'token-live-1',
      'token-live-2',
      'token-live-2',
    ]);
  });

  it('keeps the device and reports an error on a 404 whose body does not say the token is unregistered', async () => {
    // 프로젝트 ID를 잘못 넣은 경우 같은 설정 오류가 모든 사용자의 기기 행을 지우면 안 된다.
    const { adapter, devices } = setup({ send: () => errorReply(404) });
    devices.add('user-1', 'token-1');

    const error = await adapter.send(message).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ExternalServiceError);
    expect((error as Error).message).toBe('push REJECTED 404');
    expect(devices.removed).toEqual([]);
  });

  it('keeps the device on a bare google.rpc NOT_FOUND 404 without an FcmError detail', async () => {
    // 프로젝트 ID나 경로가 틀린 404도 JSON 본문과 함께 올 수 있다. FCM 고유 표시가 없으면 지우지 않는다.
    const { adapter, devices } = setup({
      send: () =>
        errorReply(404, {
          error: {
            code: 404,
            message: 'Requested entity was not found.',
            status: 'NOT_FOUND',
          },
        }),
    });
    devices.add('user-1', 'token-1');

    const error = await adapter.send(message).catch((e: unknown) => e);

    expect((error as Error).message).toBe('push REJECTED 404');
    expect(devices.removed).toEqual([]);
  });

  it('keeps the device when NOT_FOUND carries an FcmError detail with a different error code', async () => {
    const { adapter, devices } = setup({
      send: () =>
        errorReply(404, {
          error: {
            status: 'NOT_FOUND',
            details: [{ errorCode: 'SENDER_ID_MISMATCH' }],
          },
        }),
    });
    devices.add('user-1', 'token-1');

    await adapter.send(message).catch(() => undefined);

    expect(devices.removed).toEqual([]);
  });

  it('keeps the device when a body only names UNREGISTERED as its status', async () => {
    const { adapter, devices } = setup({
      send: () => errorReply(404, { error: { status: 'UNREGISTERED' } }),
    });
    devices.add('user-1', 'token-1');

    await adapter.send(message).catch(() => undefined);

    expect(devices.removed).toEqual([]);
  });

  it('deletes a device on a NOT_FOUND 404 with an FcmError detail that carries no code', async () => {
    const { adapter, devices } = setup({
      send: () =>
        errorReply(404, {
          error: {
            status: 'NOT_FOUND',
            details: [
              {
                '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError',
              },
            ],
          },
        }),
    });
    const device = devices.add('user-1', 'token-1');

    await expect(adapter.send(message)).resolves.toBeUndefined();

    expect(devices.removed).toEqual([device.id]);
  });

  it('deletes a device on a 404 whose body carries the UNREGISTERED error code', async () => {
    const { adapter, devices } = setup({
      send: () =>
        errorReply(404, {
          error: {
            code: 404,
            details: [{ errorCode: 'UNREGISTERED' }],
          },
        }),
    });
    const device = devices.add('user-1', 'token-1');

    await expect(adapter.send(message)).resolves.toBeUndefined();

    expect(devices.removed).toEqual([device.id]);
  });

  it('carries notificationId, target and role as string data', async () => {
    const { adapter, http, devices } = setup();
    devices.add('user-1', 'token-1');

    await adapter.send({
      ...message,
      data: {
        notificationId: 'n-1',
        targetKind: 'COLLABORATION',
        targetId: 'c-1',
        role: 'STORE',
      },
    });

    const [request] = sendRequests(http);
    expect(messageOf(request).data).toEqual({
      notificationId: 'n-1',
      targetKind: 'COLLABORATION',
      targetId: 'c-1',
      role: 'STORE',
    });
    for (const value of Object.values(
      messageOf(request).data as Record<string, unknown>,
    )) {
      expect(typeof value).toBe('string');
    }
    expect(messageOf(request).notification).toEqual({
      title: message.title,
      body: message.body,
    });
    expect(request.headers.authorization).toBe('Bearer access-1');
  });

  it('leaves out data keys whose value is null and an empty title', async () => {
    const { adapter, http, devices } = setup();
    devices.add('user-1', 'token-1');

    await adapter.send({
      userId: 'user-1',
      title: '',
      body: '본문',
      data: {
        notificationId: null,
        targetKind: 'HOME',
        targetId: null,
        role: 'CREATOR',
      },
    });

    const [request] = sendRequests(http);
    expect(messageOf(request).data).toEqual({
      targetKind: 'HOME',
      role: 'CREATOR',
    });
    expect(messageOf(request).notification).toEqual({ body: '본문' });
  });

  it('never logs the token or the notification body', async () => {
    const spies = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map(
      (level) => jest.spyOn(Logger.prototype, level).mockImplementation(),
    );
    const { adapter, devices } = setup({
      // 한 기기는 앱을 지웠고(정리 로그), 한 기기는 서비스 장애로 두 번 다 실패한다(경고 로그). 응답 본문에 토큰이 들어 있어도 새면 안 된다.
      send: (req) => {
        if (tokenOf(req) === 'secret-token-gone') {
          return errorReply(404, {
            error: {
              status: 'NOT_FOUND',
              details: [{ errorCode: 'UNREGISTERED' }],
            },
          });
        }
        if (tokenOf(req) === 'secret-token-down') {
          return errorReply(503, {
            error: { message: 'secret-token-down 010-0000-0001' },
          });
        }
        return sentReply();
      },
    });
    devices.add('user-1', 'secret-token-ok');
    devices.add('user-1', 'secret-token-gone');
    devices.add('user-1', 'secret-token-down');

    const error = await adapter.send(message).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ExternalServiceError);
    const logged = spies
      .flatMap((spy) => spy.mock.calls)
      .map((call) => String(call[0]))
      .join('\n');
    expect(logged).toContain('deviceId=device-3');
    expect(logged).not.toContain('secret-token');
    expect(logged).not.toContain('010-0000-0001');
    expect(logged).not.toContain('협업 문의');
    expect(logged).not.toContain('새 제안이 왔어요');
    expect(JSON.stringify(error)).not.toContain('secret-token');
    expect((error as Error).message).toBe('push UNAVAILABLE 503');
  });

  it('asks for an access token with a service account JWT signed with RS256', async () => {
    const { adapter, http, devices, clock, publicKey } = setup();
    devices.add('user-1', 'token-1');

    await adapter.send(message);

    const request = http.requests.find((r) => r.url === TOKEN_URL)!;
    expect(request.headers['content-type']).toBe(
      'application/x-www-form-urlencoded',
    );
    const form = new URLSearchParams(request.body as string);
    expect(form.get('grant_type')).toBe(
      'urn:ietf:params:oauth:grant-type:jwt-bearer',
    );
    const [header, claims, signature] = form.get('assertion')!.split('.');
    const decode = (part: string): unknown =>
      JSON.parse(Buffer.from(part, 'base64url').toString());
    expect(decode(header)).toEqual({ alg: 'RS256', typ: 'JWT' });
    const iat = Math.floor(clock.now().getTime() / 1000);
    expect(decode(claims)).toEqual({
      iss: 'push@cora-test.iam.gserviceaccount.example',
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp: iat + 3600,
    });
    // 서비스 계정의 공개 키로 서명이 맞는지 확인한다.
    expect(
      verify(
        'RSA-SHA256',
        Buffer.from(`${header}.${claims}`),
        publicKey,
        Buffer.from(signature, 'base64url'),
      ),
    ).toBe(true);
  });

  it('reuses the access token until shortly before it expires and asks once when devices send together', async () => {
    const { adapter, http, devices, clock } = setup();
    devices.add('user-1', 'token-1');
    devices.add('user-1', 'token-2');
    const tokenRequests = () =>
      http.requests.filter((r) => r.url === TOKEN_URL).length;

    await adapter.send(message);
    await adapter.send(message);
    expect(tokenRequests()).toBe(1);

    // 만료(3600초) 5분 전부터는 새로 받는다.
    clock.advance(3600 * 1000 - 5 * 60 * 1000 + 1);
    await adapter.send(message);
    expect(tokenRequests()).toBe(2);
  });

  it('retries a transient error once', async () => {
    let calls = 0;
    const { adapter, devices } = setup({
      send: () => {
        calls += 1;
        return calls === 1 ? errorReply(503) : sentReply();
      },
    });
    devices.add('user-1', 'token-1');

    await expect(adapter.send(message)).resolves.toBeUndefined();

    expect(calls).toBe(2);
  });

  it('gives up after the second transient failure', async () => {
    let calls = 0;
    const { adapter, devices } = setup({
      send: () => {
        calls += 1;
        return errorReply(500);
      },
    });
    devices.add('user-1', 'token-1');

    await expect(adapter.send(message)).rejects.toMatchObject({
      service: 'push',
      kind: 'UNAVAILABLE',
      status: 500,
    });

    expect(calls).toBe(2);
  });

  it('retries a quota error once', async () => {
    let calls = 0;
    const { adapter, devices } = setup({
      send: () => {
        calls += 1;
        return calls === 1 ? errorReply(429) : sentReply();
      },
    });
    devices.add('user-1', 'token-1');

    await expect(adapter.send(message)).resolves.toBeUndefined();

    expect(calls).toBe(2);
  });

  it('retries a network failure once', async () => {
    let calls = 0;
    const { adapter, devices } = setup({
      send: () => {
        calls += 1;
        if (calls === 1) throw new TypeError('fetch failed');
        return sentReply();
      },
    });
    devices.add('user-1', 'token-1');

    await expect(adapter.send(message)).resolves.toBeUndefined();

    expect(calls).toBe(2);
  });

  it('drops a rejected access token and sends again with a new one', async () => {
    let issued = 0;
    const used: string[] = [];
    const { adapter, devices } = setup({
      accessToken: () => accessTokenReply(`access-${(issued += 1)}`),
      send: (req) => {
        used.push(req.headers.authorization);
        return req.headers.authorization === 'Bearer access-1'
          ? errorReply(401, { error: { status: 'UNAUTHENTICATED' } })
          : sentReply();
      },
    });
    devices.add('user-1', 'token-1');

    await adapter.send(message);

    expect(used).toEqual(['Bearer access-1', 'Bearer access-2']);
  });

  it('does not retry a rejected request and keeps the device', async () => {
    let calls = 0;
    const { adapter, devices } = setup({
      send: () => {
        calls += 1;
        return errorReply(403, { error: { status: 'SENDER_ID_MISMATCH' } });
      },
    });
    const device = devices.add('user-1', 'token-1');

    await expect(adapter.send(message)).rejects.toMatchObject({
      kind: 'REJECTED',
      status: 403,
    });

    expect(calls).toBe(1);
    expect(devices.removed).not.toContain(device.id);
  });

  describe('INVALID_ARGUMENT', () => {
    const run = async (body: unknown) => {
      const { adapter, devices } = setup({
        send: () => errorReply(400, body),
      });
      const device = devices.add('user-1', 'token-1');
      const result = await adapter.send(message).catch((e: unknown) => e);
      return { device, devices, result };
    };

    it('deletes the device when the response says the registration token is not valid', async () => {
      const { device, devices, result } = await run({
        error: {
          code: 400,
          message:
            'The registration token is not a valid FCM registration token',
          status: 'INVALID_ARGUMENT',
          details: [
            {
              '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError',
              errorCode: 'INVALID_ARGUMENT',
            },
          ],
        },
      });

      expect(result).toBeUndefined();
      expect(devices.removed).toEqual([device.id]);
    });

    it('deletes the device when the only violated field is the token', async () => {
      const { device, devices, result } = await run({
        error: {
          status: 'INVALID_ARGUMENT',
          details: [
            {
              '@type': 'type.googleapis.com/google.rpc.BadRequest',
              fieldViolations: [
                { field: 'message.token', description: 'invalid' },
              ],
            },
          ],
        },
      });

      expect(result).toBeUndefined();
      expect(devices.removed).toEqual([device.id]);
    });

    it('keeps the device when the payload is what is invalid', async () => {
      const { devices, result } = await run({
        error: {
          code: 400,
          message: "Invalid value at 'message.data[0].value' (TYPE_STRING), 12",
          status: 'INVALID_ARGUMENT',
          details: [
            {
              '@type': 'type.googleapis.com/google.rpc.BadRequest',
              fieldViolations: [
                { field: 'message.data[0].value', description: 'x' },
              ],
            },
          ],
        },
      });

      expect(result).toMatchObject({ kind: 'REJECTED', status: 400 });
      expect(devices.removed).toEqual([]);
    });

    it('keeps the device when the body does not say what is invalid', async () => {
      const { devices, result } = await run({
        error: { status: 'INVALID_ARGUMENT' },
      });

      expect(result).toMatchObject({ kind: 'REJECTED', status: 400 });
      expect(devices.removed).toEqual([]);
    });
  });

  it('still sends to the other devices when one device fails', async () => {
    const { adapter, http, devices } = setup({
      send: (req) =>
        tokenOf(req) === 'token-bad' ? errorReply(403) : sentReply(),
    });
    devices.add('user-1', 'token-bad');
    devices.add('user-1', 'token-ok');

    await expect(adapter.send(message)).rejects.toMatchObject({
      kind: 'REJECTED',
    });

    expect(sendRequests(http).map(tokenOf).sort()).toEqual([
      'token-bad',
      'token-ok',
    ]);
  });

  it('fails without a response body in the error when the access token request is rejected', async () => {
    const { adapter, http, devices } = setup({
      accessToken: () =>
        new Response('{"error":"invalid_grant","detail":"secret-detail"}', {
          status: 400,
        }),
    });
    devices.add('user-1', 'token-1');

    const error = await adapter.send(message).catch((e: unknown) => e);

    expect(error).toMatchObject({ kind: 'REJECTED', status: 400 });
    expect((error as Error).message).toBe('push REJECTED 400');
    expect(sendRequests(http)).toHaveLength(0);
  });

  describe('port contract', () => {
    pushContract(() => {
      const { adapter, http, devices } = setup();
      return Promise.resolve({
        port: adapter,
        addDevices: (userId: string, count: number) => {
          for (let i = 0; i < count; i += 1) {
            devices.add(userId, `token-${userId}-${i}`);
          }
          return Promise.resolve();
        },
        deliveredDeviceCount: (userId: string) =>
          Promise.resolve(
            sendRequests(http).filter((r) =>
              tokenOf(r).startsWith(`token-${userId}-`),
            ).length,
          ),
      });
    });
  });
});

describe('parseFcmServiceAccount', () => {
  it.each([
    ['not json', 'not json'],
    ['missing fields', '{"project_id":"p"}'],
    [
      'an unreadable key',
      '{"project_id":"p","client_email":"e","private_key":"secret-pem-value"}',
    ],
  ])('rejects %s without echoing the value', (_name, raw) => {
    let message = '';
    try {
      parseFcmServiceAccount(raw);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/FCM_SERVICE_ACCOUNT_JSON/);
    expect(message).not.toContain('secret-pem-value');
  });

  it('rejects a key that is not RSA', () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const raw = JSON.stringify({
      project_id: 'p',
      client_email: 'e',
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    });
    expect(() => parseFcmServiceAccount(raw)).toThrow(/RSA/);
  });
});
