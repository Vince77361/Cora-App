import { sign } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { Clock } from '../../common/clock';
import { ExternalServiceError } from '../http/external-service-error';
import { forService, type HttpFetch } from '../http/http-fetch';
import { readJson } from '../http/read-json';
import type { FcmServiceAccount } from './fcm-service-account';
import type { PushDevice, PushDeviceStore } from './push-device-store';
import { PushData, PushPort } from './push.port';

const SERVICE = 'push';
// 사양과 확인한 출처는 docs/integrations/fcm.md.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const MESSAGING_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:jwt-bearer';
// 서명한 JWT의 유효 시간. 구글이 정한 최대치(1시간)다.
const JWT_LIFETIME_SECONDS = 3600;
// 만료 직전에 쓰다 거절되지 않도록 이만큼 일찍 새로 받는다.
const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;

interface AccessToken {
  value: string;
  expiresAtMs: number;
}

const isTokenResponse = (
  v: unknown,
): v is { access_token: string; expires_in: number } =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as { access_token?: unknown }).access_token === 'string' &&
  (v as { access_token: string }).access_token !== '' &&
  typeof (v as { expires_in?: unknown }).expires_in === 'number';

const base64url = (input: Buffer | string): string =>
  Buffer.from(input).toString('base64url');

// 푸시 알림을 FCM HTTP v1 API로 보낸다. 새 의존성 없이 서비스 계정 JWT(RS256)를 node crypto로 서명해 액세스 토큰을 받는다.
// 그 사용자의 모든 기기에 한 번씩 보내고, 서비스가 "등록되지 않은 기기"로 답하면 그 행을 지운다.
// 로그와 오류에는 기기 행 ID와 상태 코드만 남긴다: 기기 토큰 원문, 알림 제목·본문, 응답 본문은 어디에도 싣지 않는다.
export class FcmPushAdapter extends PushPort {
  private readonly logger = new Logger(FcmPushAdapter.name);
  private readonly http: HttpFetch;
  private readonly serviceAccount: FcmServiceAccount;
  private readonly devices: PushDeviceStore;
  private readonly clock: Clock;
  private cached: AccessToken | null = null;
  private pendingToken: Promise<string> | null = null;

  constructor(options: {
    serviceAccount: FcmServiceAccount;
    devices: PushDeviceStore;
    http: HttpFetch;
    clock: Clock;
  }) {
    super();
    this.serviceAccount = options.serviceAccount;
    this.devices = options.devices;
    this.clock = options.clock;
    this.http = forService(SERVICE, options.http);
  }

  async send(input: {
    userId: string;
    title: string;
    body: string;
    data?: PushData;
  }): Promise<void> {
    const devices = await this.devices.listForUser(input.userId);
    if (devices.length === 0) return;
    // 기기마다 따로 보낸다: 한 기기의 실패가 다른 기기를 막지 않는다.
    const results = await Promise.allSettled(
      devices.map((device) => this.deliver(device, input)),
    );
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (failed) throw failed.reason;
  }

  // 일시 오류(시간 초과·서비스 장애·한도·토큰 만료)는 한 번만 다시 시도한다. 알림은 두 번 오는 것보다 한 번 늦는 쪽이 낫지만
  // 쌓인 재시도가 서비스를 누르지 않게 두 번째에서 멈춘다.
  private async deliver(
    device: PushDevice,
    input: { title: string; body: string; data?: PushData },
  ): Promise<void> {
    try {
      await this.attempt(device, input);
    } catch (error) {
      if (!isTransient(error)) throw this.report(device, error);
      try {
        await this.attempt(device, input);
      } catch (retryError) {
        throw this.report(device, retryError);
      }
    }
  }

  private report(device: PushDevice, error: unknown): unknown {
    const detail =
      error instanceof ExternalServiceError
        ? `kind=${error.kind} status=${error.status ?? '-'}`
        : 'kind=unknown';
    this.logger.warn(`푸시 발송 실패 deviceId=${device.id} ${detail}`);
    return error;
  }

  private async attempt(
    device: PushDevice,
    input: { title: string; body: string; data?: PushData },
  ): Promise<void> {
    const accessToken = await this.accessToken();
    const res = await this.http(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.serviceAccount.projectId)}/messages:send`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ message: buildMessage(device, input) }),
      },
    );
    if (res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return;
    }
    const failure = await readFailure(res);
    if (failure.unregistered) {
      // 앱을 지웠거나 토큰이 만료됐다. 다시 보내도 같으니 행을 지우고 끝낸다.
      await this.devices.removeById(device.id);
      this.logger.log(`등록이 풀린 기기를 지웠어요 deviceId=${device.id}`);
      return;
    }
    if (res.status === 401) {
      // 받아 둔 액세스 토큰이 거절됐다. 버리고 새로 받아 한 번 다시 시도한다.
      this.cached = null;
      throw new ExternalServiceError(SERVICE, 'UNAVAILABLE', 401);
    }
    if (res.status === 429 || res.status >= 500) {
      throw new ExternalServiceError(SERVICE, 'UNAVAILABLE', res.status);
    }
    throw new ExternalServiceError(SERVICE, 'REJECTED', res.status);
  }

  private accessToken(): Promise<string> {
    const now = this.clock.now().getTime();
    if (
      this.cached &&
      now < this.cached.expiresAtMs - TOKEN_REFRESH_MARGIN_MS
    ) {
      return Promise.resolve(this.cached.value);
    }
    // 기기마다 동시에 부르므로 토큰 요청은 하나만 나간다.
    this.pendingToken ??= this.fetchAccessToken().finally(() => {
      this.pendingToken = null;
    });
    return this.pendingToken;
  }

  private async fetchAccessToken(): Promise<string> {
    const issuedAt = Math.floor(this.clock.now().getTime() / 1000);
    const unsigned = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(
      JSON.stringify({
        iss: this.serviceAccount.clientEmail,
        scope: MESSAGING_SCOPE,
        aud: TOKEN_URL,
        iat: issuedAt,
        exp: issuedAt + JWT_LIFETIME_SECONDS,
      }),
    )}`;
    let signature: Buffer;
    try {
      signature = sign('RSA-SHA256', Buffer.from(unsigned), {
        key: this.serviceAccount.privateKey,
      });
    } catch {
      // 오류 원문에 키 정보가 있을 수 있어 싣지 않는다.
      throw new ExternalServiceError(SERVICE, 'REJECTED');
    }
    const res = await this.http(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: GRANT_TYPE,
        assertion: `${unsigned}.${base64url(signature)}`,
      }).toString(),
    });
    const body = await readJson(SERVICE, res, isTokenResponse);
    this.cached = {
      value: body.access_token,
      expiresAtMs: this.clock.now().getTime() + body.expires_in * 1000,
    };
    return body.access_token;
  }
}

function isTransient(error: unknown): boolean {
  return (
    error instanceof ExternalServiceError &&
    (error.kind === 'TIMEOUT' || error.kind === 'UNAVAILABLE')
  );
}

// FCM 데이터 값은 문자열만 받는다. 알림함에 남지 않는 종류의 notificationId와 대상 없는 알림의 targetId는 null이라 키를 뺀다.
function buildMessage(
  device: PushDevice,
  input: { title: string; body: string; data?: PushData },
): Record<string, unknown> {
  const data: Record<string, string> = {};
  if (input.data) {
    if (input.data.notificationId !== null) {
      data.notificationId = input.data.notificationId;
    }
    data.targetKind = input.data.targetKind;
    if (input.data.targetId !== null) data.targetId = input.data.targetId;
    data.role = input.data.role;
  }
  return {
    token: device.token,
    notification: {
      ...(input.title === '' ? {} : { title: input.title }),
      body: input.body,
    },
    ...(input.data ? { data } : {}),
    android: { priority: 'HIGH' },
  };
}

// 실패 응답에서 "이 토큰은 더는 쓸 수 없다"만 읽어 낸다. 본문은 이 판단에만 쓰고 어디에도 남기지 않는다.
//  - FcmError 세부의 코드 UNREGISTERED: 등록이 풀린 기기. 구글 API 공통 상태 NOT_FOUND는 FCM 고유 표시보다 넓어서(프로젝트 ID·경로가 틀려도 같은 상태로 온다)
//    그것만으로는 지우지 않는다. NOT_FOUND는 FcmError 세부가 함께 있고 그 세부가 코드를 말하지 않을 때만 인정한다. 본문 없는 404도 지우지 않는다.
//  - 400 INVALID_ARGUMENT: 토큰 때문일 때만(공식 문서: 페이로드 문제일 수도 있으니 확인 뒤에 지운다).
//    본문이 토큰 자체를 가리키거나(message.token 위반, "registration token" 문구) 다른 필드의 위반이 없을 때가 아니면 지우지 않는다.
async function readFailure(res: Response): Promise<{ unregistered: boolean }> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  const error = recordOf(recordOf(body)?.error);
  const status = typeof error?.status === 'string' ? error.status : '';
  const details = Array.isArray(error?.details) ? error.details : [];
  const fcmDetails = details
    .map((d) => recordOf(d))
    .filter(
      (d): d is Record<string, unknown> =>
        d !== null &&
        (typeof d.errorCode === 'string' ||
          typeof d.error_code === 'string' ||
          (typeof d['@type'] === 'string' && d['@type'].endsWith('.FcmError'))),
    );
  const fcmCodes = fcmDetails
    .map((d) => d.errorCode ?? d.error_code)
    .filter((c): c is string => typeof c === 'string');

  // 본문이 등록이 풀렸다고 FCM 고유 코드로 말할 때만 지운다. 본문 없는 404나 FcmError 없는 NOT_FOUND(프로젝트 ID 오설정 등)로
  // 모든 사용자의 기기 행을 한꺼번에 지우지 않는다.
  if (
    fcmCodes.includes('UNREGISTERED') ||
    (status === 'NOT_FOUND' && fcmDetails.length > 0 && fcmCodes.length === 0)
  ) {
    return { unregistered: true };
  }

  if (res.status === 400 && status === 'INVALID_ARGUMENT') {
    const fields = details
      .map((d) => recordOf(d))
      .flatMap((d): unknown[] =>
        Array.isArray(d?.fieldViolations)
          ? (d.fieldViolations as unknown[])
          : [],
      )
      .map((v) => recordOf(v)?.field)
      .filter((f): f is string => typeof f === 'string');
    if (fields.length > 0) {
      return { unregistered: fields.every((f) => f === 'message.token') };
    }
    const message = typeof error?.message === 'string' ? error.message : '';
    return { unregistered: /registration token/i.test(message) };
  }
  return { unregistered: false };
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : null;
}
