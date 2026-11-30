import { Inject, Injectable, Logger } from '@nestjs/common';
import { Clock } from '../../core/common/clock';
import { SecretBox } from '../../core/common/crypto/secret-box';
import {
  canReadByApi,
  PlatformMetricsPort,
  PostRef,
  SnsConnection,
  SnsPlatform,
} from '../../core/integrations/platform-metrics';
import { postRefOf } from './post-ref-of';
import {
  ActiveSnsConnection,
  SnsConnectionsReader,
} from './sns-connections.reader';
import { SNS_SECRET_BOX } from './sns-secret-box';
import {
  mapReadFailure,
  outcomeOfMetrics,
  SnsReadFailedError,
  ViewReadOutcome,
} from './view-read-errors';

export type OwnershipResult = 'owned' | 'not-owned' | 'no-connection';

export interface ReadableCollaboration {
  id: string;
  creatorId: string;
  submittedAt: Date | null;
  platform: SnsPlatform | null;
  postKey: string | null;
  submittedUrl: string | null;
}

type ApiRef = PostRef & { platform: SnsConnection['platform'] };

// 연결 계정으로 게시물 소유를 확인하고 지표를 읽는다. 토큰은 이 파일의 함수 안에서만 열고,
// 지역 변수에서 포트로 넘기는 것이 전부다: 반환값·로그·오류 메시지·작업 데이터에 싣지 않는다.
// 로그에는 종류·플랫폼·협업 id만 남긴다.
@Injectable()
export class SnsMetricsService {
  private readonly logger = new Logger(SnsMetricsService.name);

  constructor(
    private readonly connections: SnsConnectionsReader,
    private readonly metrics: PlatformMetricsPort,
    @Inject(SNS_SECRET_BOX) private readonly secretBox: SecretBox,
    private readonly clock: Clock,
  ) {}

  // 호출한 쪽이 먼저 viaSnsMetrics로 길을 가른다. API로 읽을 수 없는 플랫폼이 오면 호출 실수라 Error다.
  async verifyOwned(creatorId: string, ref: PostRef): Promise<OwnershipResult> {
    const apiRef = this.requireApiRef(ref);
    const connection = await this.connections.findActive(
      creatorId,
      apiRef.platform,
    );
    // 토큰이 없거나 이미 만료된 연결은 쓸 수 없는 연결이라 없는 것과 같다.
    if (connection === null || this.isUnusable(connection)) {
      return 'no-connection';
    }
    const portConnection = this.openConnection(connection);
    try {
      const owned = await this.metrics.verifyOwnership(portConnection, apiRef);
      return owned ? 'owned' : 'not-owned';
    } catch (error) {
      // 포트 오류의 메시지에는 URL 쿼리·응답 본문·토큰이 들어 있을 수 있어 종류만 남기고 다시 던진다.
      const outcome = mapReadFailure(error, { finalAttempt: false });
      if (outcome.kind === 'UNREADABLE') {
        if (outcome.reason === 'TOKEN_EXPIRED') return 'no-connection';
        if (outcome.reason === 'NOT_OWNED') return 'not-owned';
      }
      // 소유를 알 수 없는 오류(예: 지표 없음)를 소유로 보지 않는다.
      this.logger.warn(
        `소유 확인에 실패했어요. platform=${apiRef.platform} kind=UNKNOWN`,
      );
      throw new SnsReadFailedError('UNKNOWN', safeNameOf(error));
    }
  }

  async readViews(
    collaboration: ReadableCollaboration,
    ctx: { finalAttempt: boolean },
  ): Promise<ViewReadOutcome> {
    const ref = postRefOf(collaboration);
    if (ref === null) return { kind: 'UNREADABLE', reason: 'NO_VALUE' };
    const apiRef = this.requireApiRef(ref);
    const connection = await this.connections.findActive(
      collaboration.creatorId,
      apiRef.platform,
    );
    if (connection === null || connection.accessTokenEnc === null) {
      return this.unreadable(collaboration, apiRef, 'NO_CONNECTION');
    }
    if (this.isUnusable(connection)) {
      return this.unreadable(collaboration, apiRef, 'TOKEN_EXPIRED');
    }
    let portConnection: SnsConnection;
    try {
      portConnection = this.openConnection(connection);
    } catch (error) {
      // 마지막 시도에서 던지면 그날 스냅샷이 비어 정산이 멈춘다. 못 읽은 날로 돌려주고, 설정 오류는
      // openConnection의 error 로그로 드러난다. 재시도가 남았으면 던져 큐가 다시 시도하게 한다.
      if (ctx.finalAttempt && error instanceof SnsReadFailedError) {
        return { kind: 'UNREADABLE', reason: 'NO_VALUE' };
      }
      throw error;
    }
    try {
      const metrics = await this.metrics.readMetrics(
        portConnection,
        apiRef,
        collaboration.submittedAt
          ? { submittedAt: collaboration.submittedAt }
          : undefined,
      );
      return outcomeOfMetrics(apiRef.platform, metrics);
    } catch (error) {
      let outcome: ViewReadOutcome;
      try {
        outcome = mapReadFailure(error, ctx);
      } catch (retry) {
        this.logger.warn(
          `지표 읽기를 다시 시도해요. platform=${apiRef.platform} collaboration=${collaboration.id} kind=${
            retry instanceof SnsReadFailedError ? retry.kind : 'UNKNOWN'
          }`,
        );
        throw retry;
      }
      if (outcome.kind === 'UNREADABLE') {
        return this.unreadable(collaboration, apiRef, outcome.reason);
      }
      return outcome;
    }
  }

  private unreadable(
    collaboration: ReadableCollaboration,
    ref: ApiRef,
    reason: Extract<ViewReadOutcome, { kind: 'UNREADABLE' }>['reason'],
  ): ViewReadOutcome {
    this.logger.warn(
      `지표를 읽지 못했어요. platform=${ref.platform} collaboration=${collaboration.id} reason=${reason}`,
    );
    return { kind: 'UNREADABLE', reason };
  }

  private requireApiRef(ref: PostRef): ApiRef {
    if (!canReadByApi(ref.platform)) {
      throw new Error(
        `${ref.platform}은(는) 공식 API로 읽는 플랫폼이 아니에요. viaSnsMetrics로 먼저 길을 가르세요.`,
      );
    }
    return { ...ref, platform: ref.platform };
  }

  // 토큰이 비었거나 만료 시각이 지났으면 플랫폼에 물어보지 않는다(갱신은 2단계).
  private isUnusable(connection: ActiveSnsConnection): boolean {
    if (connection.accessTokenEnc === null) return true;
    return (
      connection.accessExpiresAt !== null &&
      connection.accessExpiresAt.getTime() <= this.clock.now().getTime()
    );
  }

  // 복호화한 토큰은 포트로 넘기는 객체에만 담긴다. 열 수 없으면(키 없음·변조·다른 키) 운영 설정 오류라
  // "연결 없음"으로 삼키지 않고 error 로그를 남기고 던진다(readViews는 마지막 시도에서만 못 읽은 날로 바꾼다).
  // SecretBox의 오류 메시지는 전파하지 않고 종류만 남긴다.
  private openConnection(connection: ActiveSnsConnection): SnsConnection {
    let accessToken: string;
    try {
      accessToken = this.secretBox.open(connection.accessTokenEnc as string);
    } catch {
      this.logger.error(
        `토큰을 열 수 없어요. platform=${connection.platform} kind=UNKNOWN`,
      );
      throw new SnsReadFailedError('UNKNOWN');
    }
    return {
      platform: connection.platform,
      externalAccountId: connection.externalAccountId,
      handle: connection.handle,
      accessToken,
    };
  }
}

function safeNameOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const name = (error as { name?: unknown }).name;
  return typeof name === 'string' ? name : undefined;
}
