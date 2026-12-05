import {
  ApiMetricPlatform,
  ConnectPlatform,
} from '../../core/integrations/platform-metrics';
import type { LiveSnsConnection } from './sns-connections.repository';

// 지표를 읽을 때 필요한 연결 한 줄. 토큰은 봉한 채(accessTokenEnc)로만 오고, 여는 것은 서비스 함수 안에서뿐이다.
export interface ActiveSnsConnection {
  id: string;
  creatorId: string;
  platform: ApiMetricPlatform;
  externalAccountId: string;
  handle: string;
  accessTokenEnc: string | null;
  accessExpiresAt: Date | null;
}

// 서비스가 아는 연결 저장소의 읽기 면. Prisma 저장소(3번 작업)가 구현한다.
// 1단계의 서비스는 읽기만 하므로 쓰기(갱신·상태 변경·lastReadAt)는 여기 두지 않는다 — 2단계가 쓴다.
export abstract class SnsConnectionsReader {
  // status가 ACTIVE이고 지워지지 않은 연결만 돌려준다. 없으면 null.
  abstract findActive(
    creatorId: string,
    platform: ApiMetricPlatform,
  ): Promise<ActiveSnsConnection | null>;

  // 재연결이 필요한 연결(NEEDS_RECONNECT)까지 돌려준다. 소유 확인이 "연결 없음"과 "다시 연결 필요"를
  // 가르려면 상태를 알아야 해서다. 해제(REVOKED)·지워진 행은 없는 것이다.
  abstract findLive(
    creatorId: string,
    platform: ConnectPlatform,
  ): Promise<LiveSnsConnection | null>;
}
