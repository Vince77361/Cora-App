import {
  SnsCallbackKind,
  SnsCallbackPort,
  SnsCallbackRequest,
} from './sns-callback.port';
import { ConnectPlatform } from './sns-platform-gate';

export const FAKE_CALLBACK_SIGNATURE_HEADER = 'x-fake-sns-signature';
export const FAKE_CALLBACK_SIGNATURE = 'fake-signed';

// 가짜 콜백 검증: 서명 헤더가 약속한 값이고 본문 JSON에 문자열 externalAccountId가 있을 때만 받는다.
// 실제 서명(Meta의 signed_request 등)은 3단계 어댑터가 검증한다.
export class FakeSnsCallbackAdapter extends SnsCallbackPort {
  verify(
    _platform: ConnectPlatform,
    _kind: SnsCallbackKind,
    req: SnsCallbackRequest,
  ): Promise<{ externalAccountId: string } | null> {
    if (
      req.headers[FAKE_CALLBACK_SIGNATURE_HEADER] !== FAKE_CALLBACK_SIGNATURE
    ) {
      return Promise.resolve(null);
    }
    let body: unknown;
    try {
      body = JSON.parse(req.rawBody);
    } catch {
      return Promise.resolve(null);
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return Promise.resolve(null);
    }
    const id = (body as { externalAccountId?: unknown }).externalAccountId;
    if (typeof id !== 'string' || id.length === 0) return Promise.resolve(null);
    return Promise.resolve({ externalAccountId: id });
  }
}
