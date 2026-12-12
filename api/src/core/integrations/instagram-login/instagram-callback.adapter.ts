import {
  parseMetaSignedRequest,
  SnsCallbackPort,
  type ConnectPlatform,
  type SnsCallbackKind,
  type SnsCallbackRequest,
} from '../platform-metrics';

// 포트의 ConnectPlatform에는 아직 INSTAGRAM이 없다(연결 API로 옮기는 4번 작업이 더한다). 그때까지 구현이 먼저 받는다.
type CallbackPlatform = ConnectPlatform | 'INSTAGRAM';

// 인스타그램의 해제·삭제 콜백 검증. Meta가 form(`signed_request=...`)으로 보내고,
// 서명은 앱 시크릿으로 맺힌다. 두 종류(해제·삭제)가 같은 모양이라 kind는 보지 않는다.
export class InstagramCallbackAdapter extends SnsCallbackPort {
  private readonly appSecret: string;

  constructor(deps: { appSecret: string }) {
    super();
    this.appSecret = deps.appSecret;
  }

  verify(
    platform: CallbackPlatform,
    _kind: SnsCallbackKind,
    req: SnsCallbackRequest,
  ): Promise<{ externalAccountId: string } | null> {
    if (platform !== 'INSTAGRAM') return Promise.resolve(null);
    const signedRequest = new URLSearchParams(req.rawBody).get(
      'signed_request',
    );
    if (!signedRequest) return Promise.resolve(null);
    const parsed = parseMetaSignedRequest(signedRequest, this.appSecret);
    return Promise.resolve(
      parsed === null ? null : { externalAccountId: parsed.userId },
    );
  }
}
