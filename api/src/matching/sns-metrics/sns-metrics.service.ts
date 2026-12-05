import { Inject, Injectable, Logger } from '@nestjs/common';
import { Clock } from '../../core/common/clock';
import { SecretBox } from '../../core/common/crypto/secret-box';
import { SnsPlatformGate } from '../../core/common/sns-platform-gate.service';
import {
  CONNECT_PLATFORMS,
  ConnectPlatform,
  PlatformMetricsPort,
  PostRef,
  SnsConnection,
  SnsPlatform,
} from '../../core/integrations/platform-metrics';
import { postRefOf } from './post-ref-of';
import { SnsConnectionsReader } from './sns-connections.reader';
import { SnsConnectionsService } from './sns-connections.service';
import { SNS_SECRET_BOX } from './sns-secret-box';
import {
  mapReadFailure,
  outcomeOfMetrics,
  SnsReadFailedError,
  ViewReadOutcome,
} from './view-read-errors';

// needs-reconnect: 연결은 있지만 토큰이 거절돼 다시 연결해야 한다(제출 문구가 "연결 없음"과 다르다).
export type OwnershipResult =
  'owned' | 'not-owned' | 'no-connection' | 'needs-reconnect';

export interface ReadableCollaboration {
  id: string;
  creatorId: string;
  submittedAt: Date | null;
  platform: SnsPlatform | null;
  postKey: string | null;
  submittedUrl: string | null;
}

type ApiRef = PostRef & { platform: ConnectPlatform };

// 토큰을 열어 포트에 넘길 때 필요한 연결 한 줄(ActiveSnsConnection과 LiveSnsConnection이 모두 맞는다).
interface OpenableConnection {
  id: string;
  platform: SnsConnection['platform'];
  externalAccountId: string;
  handle: string;
  accessTokenEnc: string | null;
  accessExpiresAt: Date | null;
}

type ReadAttempt = ViewReadOutcome | 'GIVE_UP';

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
    private readonly gate: SnsPlatformGate,
    // 읽기 직전의 토큰 갱신과 읽기 기록. 같은 모듈의 서비스라 직접 받는다.
    private readonly connectionsService: SnsConnectionsService,
  ) {}

  // 호출한 쪽이 먼저 viaSnsMetrics로 길을 가른다. 새 길 플랫폼이 아니면 호출 실수라 Error다.
  // 던지는 것은 SnsReadFailedError(일시 오류)뿐이고, 나머지는 결과 값으로 돌려준다.
  async verifyOwned(creatorId: string, ref: PostRef): Promise<OwnershipResult> {
    const apiRef = this.requireApiRef(ref);
    const live = await this.connections.findLive(creatorId, apiRef.platform);
    if (live === null || live.accessTokenEnc === null) {
      return this.denied(apiRef, 'NO_CONNECTION', 'no-connection');
    }
    if (live.status === 'NEEDS_RECONNECT') {
      return this.denied(apiRef, 'NEEDS_RECONNECT', 'needs-reconnect');
    }
    // 만료가 가까운 토큰은 읽기와 같은 기준으로 먼저 갱신한다(일시 오류면 SnsReadFailedError가 올라간다).
    if ((await this.connectionsService.ensureFresh(live.id)) === 'RECONNECT') {
      return this.denied(apiRef, 'NEEDS_RECONNECT', 'needs-reconnect');
    }
    // 갱신이 토큰을 바꿨을 수 있어 다시 읽는다.
    const connection = await this.connections.findLive(
      creatorId,
      apiRef.platform,
    );
    if (connection === null || connection.accessTokenEnc === null) {
      return this.denied(apiRef, 'NO_CONNECTION', 'no-connection');
    }
    if (connection.status === 'NEEDS_RECONNECT') {
      return this.denied(apiRef, 'NEEDS_RECONNECT', 'needs-reconnect');
    }
    // 갱신 뒤에도 만료된 토큰이면 연결은 있으나 쓸 수 없으니 다시 연결해야 한다.
    if (this.isUnusable(connection)) {
      return this.denied(apiRef, 'TOKEN_EXPIRED', 'needs-reconnect');
    }
    let result = await this.checkOwnership(connection, apiRef);
    if (result === 'TOKEN_REJECTED') {
      // 플랫폼이 토큰을 거절했다. 읽기와 같게 한 번만 강제로 갱신해 다시 확인하고, 그래도 거절이면 다시 연결 상태로 둔다.
      // 이미 연결이 있는 사용자에게 "연결 없음"으로 안내하면 안 된다.
      if (
        (await this.connectionsService.ensureFresh(live.id, {
          force: true,
        })) === 'RECONNECT'
      ) {
        return this.denied(apiRef, 'NEEDS_RECONNECT', 'needs-reconnect');
      }
      const again = await this.connections.findLive(creatorId, apiRef.platform);
      if (again === null || again.accessTokenEnc === null) {
        return this.denied(apiRef, 'NO_CONNECTION', 'no-connection');
      }
      if (again.status === 'NEEDS_RECONNECT' || this.isUnusable(again)) {
        return this.denied(apiRef, 'NEEDS_RECONNECT', 'needs-reconnect');
      }
      result = await this.checkOwnership(again, apiRef);
      if (result === 'TOKEN_REJECTED') {
        // 거절된 토큰은 again이 가졌던 값이다. 그대로일 때만 표시한다.
        await this.connectionsService.markNeedsReconnect(again.id, {
          accessTokenEnc: again.accessTokenEnc,
          refreshTokenEnc: again.refreshTokenEnc,
        });
        return this.denied(apiRef, 'TOKEN_EXPIRED', 'needs-reconnect');
      }
    }
    return result === 'owned'
      ? 'owned'
      : this.denied(apiRef, 'NOT_OWNED', 'not-owned');
  }

  // 포트로 소유를 한 번 묻는다. 토큰 거절은 값으로, 그 밖의 알 수 없는 오류는 SnsReadFailedError로 돌려준다.
  private async checkOwnership(
    connection: OpenableConnection,
    apiRef: ApiRef,
  ): Promise<'owned' | 'not-owned' | 'TOKEN_REJECTED'> {
    const portConnection = this.openConnection(connection);
    try {
      const owned = await this.metrics.verifyOwnership(portConnection, apiRef);
      return owned ? 'owned' : 'not-owned';
    } catch (error) {
      // 포트 오류의 메시지에는 URL 쿼리·응답 본문·토큰이 들어 있을 수 있어 종류만 남기고 다시 던진다.
      const outcome = mapReadFailure(error, { finalAttempt: false });
      if (outcome.kind === 'UNREADABLE') {
        if (outcome.reason === 'TOKEN_EXPIRED') return 'TOKEN_REJECTED';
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
    // 게이트를 닫은 플랫폼은 이미 진행 중인 협업이어도 플랫폼도 저장소 쓰기도 건드리지 않는다.
    // 던지면 그날 스냅샷이 비어 정산이 막히므로 못 읽은 날로 돌려주고 3일 캡처 규칙에 맡긴다(설계 Review Focus 5).
    if (!this.gate.isOpen(apiRef.platform)) {
      return this.unreadable(collaboration, apiRef, 'NO_CONNECTION');
    }
    const { outcome, connectionId } = await this.read(
      collaboration,
      apiRef,
      ctx,
    );
    return this.settle(collaboration, apiRef, connectionId, outcome);
  }

  // 읽고, 어느 연결을 읽었는지(없으면 null)와 함께 돌려준다. 기록은 settle이 한다.
  private async read(
    collaboration: ReadableCollaboration,
    apiRef: ApiRef,
    ctx: { finalAttempt: boolean },
  ): Promise<{ outcome: ViewReadOutcome; connectionId: string | null }> {
    const none = (
      reason: Extract<ViewReadOutcome, { kind: 'UNREADABLE' }>['reason'],
      connectionId: string | null,
    ) => ({
      outcome: { kind: 'UNREADABLE', reason } as ViewReadOutcome,
      connectionId,
    });
    const find = () =>
      this.connections.findActive(collaboration.creatorId, apiRef.platform);

    const first = await find();
    if (first === null) return none('NO_CONNECTION', null);
    if (first.accessTokenEnc === null) return none('NO_CONNECTION', first.id);
    const id = first.id;

    const fresh = await this.refresh(id, ctx, false);
    if (fresh === 'GIVE_UP') return none('NO_VALUE', null);
    if (fresh === 'RECONNECT') return none('TOKEN_EXPIRED', id);
    // 갱신이 토큰을 바꿨을 수 있어 다시 읽는다.
    let current = await find();
    if (current === null || current.accessTokenEnc === null) {
      return none('NO_CONNECTION', current?.id ?? null);
    }
    if (this.isUnusable(current)) return none('TOKEN_EXPIRED', id);

    let attempt = await this.attempt(collaboration, apiRef, current, ctx);
    if (attempt !== 'GIVE_UP' && isTokenExpired(attempt)) {
      // 플랫폼이 토큰을 거절했다. 기준 시각과 상관없이 한 번만 강제로 갱신해 다시 읽고, 그래도 거절이면 만료로 본다.
      const forced = await this.refresh(id, ctx, true);
      if (forced === 'GIVE_UP') return none('NO_VALUE', null);
      if (forced === 'RECONNECT') return none('TOKEN_EXPIRED', id);
      current = await find();
      if (current === null || current.accessTokenEnc === null) {
        return none('NO_CONNECTION', current?.id ?? null);
      }
      if (this.isUnusable(current)) return none('TOKEN_EXPIRED', id);
      attempt = await this.attempt(collaboration, apiRef, current, ctx);
      if (attempt !== 'GIVE_UP' && isTokenExpired(attempt)) {
        // 갱신한 토큰도 거절이면 사용자가 다시 연결해야 한다(설계 Ruling 14). 결과는 그대로 TOKEN_EXPIRED다.
        await this.markRejected(collaboration.creatorId, apiRef, current);
      }
    }
    // 마지막 시도에서 던지면 그날 스냅샷이 비어 정산이 멈춘다. 못 읽은 날로 돌려주되, 연결의 오류 기록은
    // 갱신 쪽이 이미 더 구체적인 종류로 남겼으므로 덮어쓰지 않는다(연결 id를 비운다).
    if (attempt === 'GIVE_UP') return none('NO_VALUE', null);
    return { outcome: attempt, connectionId: id };
  }

  // 읽기 경로의 연결 줄(findActive)에는 갱신 토큰이 없어, 표시 직전에 같은 연결을 다시 읽어 봉한 토큰 쌍을 얻는다.
  // 거절된 access token이 이미 바뀌었으면(그사이 갱신·재연결) 멀쩡한 연결이라 표시하지 않는다.
  private async markRejected(
    creatorId: string,
    apiRef: ApiRef,
    rejected: OpenableConnection,
  ): Promise<void> {
    const live = await this.connections.findLive(creatorId, apiRef.platform);
    if (live === null || live.accessTokenEnc !== rejected.accessTokenEnc) {
      return;
    }
    await this.connectionsService.markNeedsReconnect(live.id, {
      accessTokenEnc: live.accessTokenEnc,
      refreshTokenEnc: live.refreshTokenEnc,
    });
  }

  // 갱신. 일시 오류(SnsReadFailedError)는 마지막 시도면 못 읽은 날로, 아니면 던져 큐가 다시 시도하게 한다.
  private async refresh(
    connectionId: string,
    ctx: { finalAttempt: boolean },
    force: boolean,
  ): Promise<'OK' | 'RECONNECT' | 'GIVE_UP'> {
    try {
      return await this.connectionsService.ensureFresh(
        connectionId,
        force ? { force: true } : undefined,
      );
    } catch (error) {
      if (ctx.finalAttempt && error instanceof SnsReadFailedError) {
        return 'GIVE_UP';
      }
      throw error;
    }
  }

  // 포트로 한 번 읽는다. 토큰을 열 수 없을 때 마지막 시도면 'GIVE_UP', 아니면 던진다.
  private async attempt(
    collaboration: ReadableCollaboration,
    apiRef: ApiRef,
    connection: OpenableConnection,
    ctx: { finalAttempt: boolean },
  ): Promise<ReadAttempt> {
    let portConnection: SnsConnection;
    try {
      portConnection = this.openConnection(connection);
    } catch (error) {
      // 설정 오류는 openConnection의 error 로그로 드러난다. 재시도가 남았으면 던져 큐가 다시 시도하게 한다.
      if (ctx.finalAttempt && error instanceof SnsReadFailedError) {
        return 'GIVE_UP';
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
      try {
        return mapReadFailure(error, ctx);
      } catch (retry) {
        this.logger.warn(
          `지표 읽기를 다시 시도해요. platform=${apiRef.platform} collaboration=${collaboration.id} kind=${
            retry instanceof SnsReadFailedError ? retry.kind : 'UNKNOWN'
          }`,
        );
        throw retry;
      }
    }
  }

  // 결과를 연결에 기록한다: 읽었으면 lastReadAt, 못 읽었으면 이유. 기록이 실패해도 결과는 그대로다(설계 Ruling 15).
  private async settle(
    collaboration: ReadableCollaboration,
    apiRef: ApiRef,
    connectionId: string | null,
    outcome: ViewReadOutcome,
  ): Promise<ViewReadOutcome> {
    if (outcome.kind === 'VIEWS') {
      if (connectionId !== null)
        await this.safely(() =>
          this.connectionsService.recordRead(connectionId),
        );
      return outcome;
    }
    this.logUnreadable(collaboration, apiRef, outcome.reason);
    if (connectionId !== null)
      await this.safely(() =>
        this.connectionsService.recordError(connectionId, outcome.reason),
      );
    return outcome;
  }

  // 기록은 SnsConnectionsService가 스스로 실패를 삼키지만, 정산이 기록 때문에 막히지 않게 여기서도 한 번 더 막는다.
  private async safely(record: () => Promise<void>): Promise<void> {
    try {
      await record();
    } catch {
      this.logger.warn('읽기 기록에 실패했어요. kind=UNKNOWN');
    }
  }

  private unreadable(
    collaboration: ReadableCollaboration,
    ref: ApiRef,
    reason: Extract<ViewReadOutcome, { kind: 'UNREADABLE' }>['reason'],
  ): ViewReadOutcome {
    this.logUnreadable(collaboration, ref, reason);
    return { kind: 'UNREADABLE', reason };
  }

  private logUnreadable(
    collaboration: ReadableCollaboration,
    ref: ApiRef,
    reason: string,
  ): void {
    this.logger.warn(
      `지표를 읽지 못했어요. platform=${ref.platform} collaboration=${collaboration.id} reason=${reason}`,
    );
  }

  // 소유 확인이 막힌 가지마다 종류만 남긴다.
  private denied(
    ref: ApiRef,
    kind: string,
    result: OwnershipResult,
  ): OwnershipResult {
    this.logger.warn(
      `소유 확인을 통과하지 못했어요. platform=${ref.platform} kind=${kind}`,
    );
    return result;
  }

  // 새 길(틱톡·스레드)이 아니면 호출 실수라 Error다. 인스타그램은 옛 길이라 여기로 오지 않는다.
  private requireApiRef(ref: PostRef): ApiRef {
    if (!(CONNECT_PLATFORMS as readonly string[]).includes(ref.platform)) {
      throw new Error(
        `${ref.platform}은(는) 공식 API로 읽는 플랫폼이 아니에요. viaSnsMetrics로 먼저 길을 가르세요.`,
      );
    }
    return { ...ref, platform: ref.platform as ConnectPlatform };
  }

  // 토큰이 비었거나 만료 시각이 지났으면 플랫폼에 물어보지 않는다(갱신은 ensureFresh가 먼저 했다).
  private isUnusable(connection: OpenableConnection): boolean {
    if (connection.accessTokenEnc === null) return true;
    return (
      connection.accessExpiresAt !== null &&
      connection.accessExpiresAt.getTime() <= this.clock.now().getTime()
    );
  }

  // 복호화한 토큰은 포트로 넘기는 객체에만 담긴다. 열 수 없으면(키 없음·변조·다른 키) 운영 설정 오류라
  // "연결 없음"으로 삼키지 않고 error 로그를 남기고 던진다(readViews는 마지막 시도에서만 못 읽은 날로 바꾼다).
  // SecretBox의 오류 메시지는 전파하지 않고 종류만 남긴다.
  private openConnection(connection: OpenableConnection): SnsConnection {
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

function isTokenExpired(outcome: ViewReadOutcome): boolean {
  return outcome.kind === 'UNREADABLE' && outcome.reason === 'TOKEN_EXPIRED';
}

function safeNameOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const name = (error as { name?: unknown }).name;
  return typeof name === 'string' ? name : undefined;
}
