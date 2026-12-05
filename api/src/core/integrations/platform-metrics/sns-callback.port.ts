import { ConnectPlatform } from './sns-platform-gate';

// 플랫폼이 보내는 해제·삭제 통지의 종류. 경로(…/deauthorize, …/data-deletion)가 정한다.
export type SnsCallbackKind = 'DEAUTHORIZE' | 'DATA_DELETION';

// 콜백의 원문. 서명은 원문 바이트에 대한 것이라 파싱한 객체가 아니라 rawBody 그대로 받는다.
export interface SnsCallbackRequest {
  rawBody: string;
  headers: Record<string, string | undefined>;
}

// 플랫폼의 해제·삭제 콜백을 검증하는 포트. 서명이 틀리거나 형식이 맞지 않으면 null이다
// (서비스는 이유를 구분하지 않고 401로 돌려, 서명 검증의 어느 단계에서 실패했는지 알려 주지 않는다).
export abstract class SnsCallbackPort {
  abstract verify(
    platform: ConnectPlatform,
    kind: SnsCallbackKind,
    req: SnsCallbackRequest,
  ): Promise<{ externalAccountId: string } | null>;
}
