import { randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../accounts/users/users.service';
import { readTerms } from '../../accounts/stores/reward-terms';
import { isMoneyHeld } from '../../collab/collaborations/collaboration-stage';
import { CollaborationsRepository } from '../../collab/collaborations/collaborations.repository';
import { Clock } from '../../core/common/clock';
import { SecretBox } from '../../core/common/crypto/secret-box';
import { AppError } from '../../core/common/errors/app-error';
import { SnsPlatformGate } from '../../core/common/sns-platform-gate.service';
import {
  ConnectPlatform,
  platformOfFormat,
  SnsCallbackKind,
  SnsCallbackPort,
  SnsCallbackRequest,
  SnsConnectPort,
  SnsPersonalAccountError,
  SnsRateLimitedError,
  SnsTokenExpiredError,
  SnsTokenSet,
} from '../../core/integrations/platform-metrics';
import {
  createOAuthState,
  pkceChallengeFor,
  pkceVerifierFor,
  verifyOAuthState,
} from './oauth-state';
import { SnsConnectionsRepository } from './sns-connections.repository';
import type {
  LiveSnsConnection,
  SnsConnectionsStore,
} from './sns-connections.repository';
import { SNS_SECRET_BOX } from './sns-secret-box';
import { SnsReadFailedError, SnsReadFailedKind } from './view-read-errors';

// 서비스가 밖에 내놓는 연결 한 줄. 토큰은 물론 계정 아이디(externalAccountId)도 싣지 않는다.
export interface SnsConnectionSummary {
  platform: ConnectPlatform;
  handle: string;
  status: 'ACTIVE' | 'NEEDS_RECONNECT';
  connectedAt: Date;
}

export type EnsureFreshResult = 'OK' | 'RECONNECT';

export type SnsCallbackResult =
  | { ok: false }
  | { ok: true; deletion: { url: string; confirmationCode: string } | null };

const MIN_MS = 60 * 1000;
const HOUR_MS = 60 * MIN_MS;
const DAY_MS = 24 * HOUR_MS;

// 갱신 기준(설계 Ruling 13·B8): access token이 이만큼보다 적게 남았으면 갱신한다.
// 틱톡 access는 24시간이라 읽기 직전에 갱신하고, 인스타그램·스레드의 장기 토큰(60일)은 7일 전부터 갱신한다.
const REFRESH_WINDOW_MS: Record<ConnectPlatform, number> = {
  INSTAGRAM: 7 * DAY_MS,
  TIKTOK: 2 * HOUR_MS,
  THREADS: 7 * DAY_MS,
};
// 하루 작업만 쓰는 기준: 틱톡 refresh token이 30일 안에 끝나면 갱신해 새 refresh token을 받는다.
const TIKTOK_REFRESH_TOKEN_WINDOW_MS = 30 * DAY_MS;

const HANDLE = /^[a-z0-9._]{1,30}$/;
const STATE_KEY_BYTES = 32;

const MSG_RESTART = '연결을 다시 시작해 주세요.';
const MSG_CLOSED = '아직 연결할 수 없는 플랫폼이에요.';
const MSG_TAKEN = '이미 다른 크리에이터가 연결한 계정이에요.';
const MSG_NO_CONNECTION = '연결된 계정이 없어요.';
const MSG_SWITCH_BLOCKED =
  '진행 중인 협업이 있어 지금은 다른 계정으로 바꿀 수 없어요.';
const MSG_DISCONNECT_BLOCKED =
  '진행 중인 협업이 있어 지금은 연동을 해제할 수 없어요.';
const MSG_NOT_CONFIGURED = 'SNS 연결 설정이 아직 끝나지 않았어요.';
const MSG_HANDLE = '계정 아이디는 영문, 숫자, 점, 밑줄만 쓸 수 있어요.';
// 앱이 이 문구의 앞부분으로 개인 계정 안내를 가른다(3단계 설계 5.2). 글자를 바꾸지 않는다.
// 포트폴리오 가져오기(instagram 모듈)도 같은 문구로 답해야 해서 내놓는다.
export const MSG_PERSONAL_ACCOUNT =
  '개인 계정은 연동할 수 없어요. 인스타그램 앱에서 프로페셔널 계정으로 바꾼 뒤 다시 연동해 주세요.';
// 옛 instagram_connections에서 옮긴 행의 계정 id 표지(마이그레이션 20261212090000). 실제 계정 id가 없어 핸들을 붙였다.
const LEGACY_ACCOUNT_PREFIX = 'legacy:';

// 오류의 이름이 클래스 이름 모양(대문자로 시작하고 Error·Exception으로 끝남)일 때만 로그에 남긴다.
// 포트가 토큰이 든 문자열이나 이름 자리에 값을 넣은 객체를 던져도 로그로 새지 않게 하려는 것이다.
const SAFE_NAME = /^[A-Z][A-Za-z0-9]{0,47}(Error|Exception)$/;

function kindOf(error: unknown): string {
  if (typeof error !== 'object' || error === null) return 'UNKNOWN';
  const name = (error as { name?: unknown }).name;
  return typeof name === 'string' && SAFE_NAME.test(name) ? name : 'UNKNOWN';
}

// 번들·직렬화를 거쳐 instanceof가 깨져도 포트 오류를 알아보도록 name도 본다.
function isPortError(error: unknown, type: { name: string }): boolean {
  if (typeof error !== 'object' || error === null) return false;
  return (
    error instanceof (type as new (...args: never[]) => Error) ||
    (error as { name?: unknown }).name === type.name
  );
}

function normalizeHandle(raw: string): string {
  const handle = raw.trim().replace(/^@/, '').toLowerCase();
  if (!HANDLE.test(handle)) throw new AppError('VALIDATION_FAILED', MSG_HANDLE);
  return handle;
}

// 크리에이터의 Instagram·TikTok·Threads 계정 연결: 연결 시작·완료·해제, 토큰 갱신, 플랫폼의 해제·삭제 콜백.
// 토큰은 이 파일의 함수 안에서만 열고 봉하며, 반환값·로그·오류에 싣지 않는다. 로그에는 종류·플랫폼만 남긴다.
@Injectable()
export class SnsConnectionsService {
  private readonly logger = new Logger(SnsConnectionsService.name);

  constructor(
    @Inject(SnsConnectionsRepository)
    private readonly store: SnsConnectionsStore,
    private readonly connect: SnsConnectPort,
    private readonly callback: SnsCallbackPort,
    private readonly users: UsersService,
    private readonly collaborations: CollaborationsRepository,
    @Inject(SNS_SECRET_BOX) private readonly secretBox: SecretBox,
    private readonly gate: SnsPlatformGate,
    private readonly config: ConfigService,
    private readonly clock: Clock,
  ) {}

  async begin(
    userId: string,
    platform: ConnectPlatform,
  ): Promise<{ connectUrl: string }> {
    await this.assertCreator(userId);
    this.assertOpen(platform);
    const key = this.stateKey();
    const state = createOAuthState(
      key,
      { creatorId: userId, platform },
      this.clock.now(),
    );
    // PKCE(S256)는 틱톡에만 요구한다. verifier는 저장하지 않고 완료 때 state로 다시 만든다.
    const codeChallenge =
      platform === 'TIKTOK'
        ? pkceChallengeFor(pkceVerifierFor(key, state))
        : undefined;
    try {
      return await this.connect.beginConnect(platform, userId, {
        state,
        ...(codeChallenge === undefined ? {} : { codeChallenge }),
      });
    } catch (error) {
      // 포트 오류의 메시지·값에는 주소나 키가 들어 있을 수 있어 종류만 남기고 고정 문구로 바꾼다(complete와 같다).
      this.logger.warn(
        `계정 연결을 시작하지 못했어요. platform=${platform} kind=${kindOf(error)}`,
      );
      throw new AppError('INTERNAL', MSG_NOT_CONFIGURED);
    }
  }

  async complete(
    userId: string,
    platform: ConnectPlatform,
    input: { code: string; state: string },
  ): Promise<SnsConnectionSummary> {
    await this.assertCreator(userId);
    this.assertOpen(platform);
    const key = this.stateKey();
    const now = this.clock.now();

    // state를 만든 사람·플랫폼과 지금 요청이 같아야 한다(남의 state를 가로채 연결하는 로그인 CSRF 방지).
    const verified = verifyOAuthState(key, input.state, now);
    if (
      !verified.ok ||
      verified.payload.creatorId !== userId ||
      verified.payload.platform !== platform
    ) {
      throw new AppError('VALIDATION_FAILED', MSG_RESTART);
    }

    let connected: Awaited<ReturnType<SnsConnectPort['completeConnect']>>;
    try {
      connected = await this.connect.completeConnect(platform, userId, {
        code: input.code.trim(),
        codeVerifier:
          platform === 'TIKTOK' ? pkceVerifierFor(key, input.state) : undefined,
      });
    } catch (error) {
      // 개인 계정은 다시 시도해도 같으니 사용자가 할 일(프로페셔널 계정으로 바꾸기)을 알려 준다.
      if (isPortError(error, SnsPersonalAccountError)) {
        throw new AppError('CONFLICT', MSG_PERSONAL_ACCOUNT);
      }
      // 플랫폼 오류의 메시지·값에는 code·토큰·응답 본문이 들어 있을 수 있어 종류만 남긴다.
      // 코드가 한 번 쓰이면 다시 못 쓰므로 사용자가 해야 할 일은 처음부터 다시 연결하는 것이다.
      this.logger.warn(
        `계정 연결을 끝내지 못했어요. platform=${platform} kind=${kindOf(error)}`,
      );
      throw new AppError('VALIDATION_FAILED', MSG_RESTART);
    }

    const handle = normalizeHandle(connected.handle);

    // 같은 크리에이터가 다른 계정으로 바꾸면 그 플랫폼 협업이 읽던 계정이 사라진다(같은 계정 재연결은 막지 않는다).
    // 옛 표에서 옮긴 행은 계정 id 대신 'legacy:{핸들}'이라, 핸들이 같으면 같은 계정의 재연결로 본다:
    // 그래야 옮겨진 크리에이터가 진행 중인 릴스 협업이 있어도 다시 연결해 조회수를 읽게 할 수 있다.
    const mine = await this.store.findLive(userId, platform);
    if (
      mine !== null &&
      mine.externalAccountId !== connected.externalAccountId &&
      mine.externalAccountId !== `${LEGACY_ACCOUNT_PREFIX}${handle}`
    ) {
      await this.assertNoInProgress(userId, platform, MSG_SWITCH_BLOCKED);
    }
    const holder = await this.store.findLiveByAccount(
      platform,
      connected.externalAccountId,
    );
    if (holder !== null && holder.creatorId !== userId) {
      throw new AppError('CONFLICT', MSG_TAKEN);
    }

    const { token } = connected;
    // 인스타그램이면 저장소가 같은 트랜잭션에서 거울(instagram_connections)과 프로필 아이디도 쓴다(설계 5.3).
    // 거울 아이디를 다른 크리에이터가 갖고 있어도(옛 행) null이 와 아래 409로 간다.
    const saved = await this.store.upsert(
      userId,
      platform,
      {
        externalAccountId: connected.externalAccountId,
        handle,
        scopes: connected.scopes,
        accessTokenEnc: this.secretBox.seal(token.accessToken),
        refreshTokenEnc:
          token.refreshToken === null
            ? null
            : this.secretBox.seal(token.refreshToken),
        accessExpiresAt: token.accessExpiresAt,
        refreshExpiresAt: token.refreshExpiresAt,
        consentedAt: now,
      },
      { followers: connected.followers },
    );
    // 검사와 저장 사이에 다른 크리에이터가 먼저 같은 계정을 연결한 경우다.
    if (saved === null) throw new AppError('CONFLICT', MSG_TAKEN);
    return { platform, handle, status: 'ACTIVE', connectedAt: now };
  }

  // 닫힌 플랫폼의 연결도 보여 준다(해제할 수 있어야 하므로). REVOKED는 없는 연결이라 뺀다.
  async listMine(userId: string): Promise<SnsConnectionSummary[]> {
    await this.assertCreator(userId);
    const rows = await this.store.listLive(userId);
    return rows.map((row) => ({
      platform: row.platform,
      handle: row.handle,
      status: row.status,
      connectedAt: row.consentedAt,
    }));
  }

  // 해제는 게이트가 닫혀 있어도 된다: 사용자가 자기 데이터를 거둘 권리라 막지 않는다(설계 Ruling 3).
  async disconnect(userId: string, platform: ConnectPlatform): Promise<void> {
    await this.assertCreator(userId);
    const connection = await this.store.findLive(userId, platform);
    if (connection === null) {
      throw new AppError('NOT_FOUND', MSG_NO_CONNECTION);
    }
    await this.assertNoInProgress(userId, platform, MSG_DISCONNECT_BLOCKED);

    // 플랫폼 쪽 해제는 최선을 다하되, 실패해도 우리 쪽 정리는 한다(토큰이 남으면 안 된다).
    const tokens = this.tryOpenTokens(connection);
    if (tokens === null) {
      this.logger.warn(
        `토큰을 열 수 없어 플랫폼 해제를 건너뛰었어요. platform=${platform} kind=UNKNOWN`,
      );
    } else {
      try {
        await this.connect.revoke(platform, tokens);
      } catch (error) {
        this.logger.warn(
          `플랫폼 연결 해제에 실패했어요. platform=${platform} kind=${kindOf(error)}`,
        );
      }
    }
    await this.store.revoke(connection.id, {
      reason: 'USER_DISCONNECTED',
      deleted: false,
      at: this.clock.now(),
    });
  }

  // 회원 탈퇴: 크리에이터의 SNS 연결을 모두 해제한다. 해제와 달리 역할·진행 중 검사를 하지 않는다(탈퇴 쪽이 이미 막을 것을 막았다).
  // 플랫폼 쪽 해제는 최선을 다하되 실패해도 우리 쪽 토큰은 꼭 지운다. 정산 증빙(view_snapshots)은 남는다.
  async revokeAllForDeletedUser(userId: string): Promise<void> {
    const connections = await this.store.listLive(userId);
    for (const connection of connections) {
      const tokens = this.tryOpenTokens(connection);
      if (tokens !== null) {
        try {
          await this.connect.revoke(connection.platform, tokens);
        } catch (error) {
          this.logger.warn(
            `플랫폼 연결 해제에 실패했어요. platform=${connection.platform} kind=${kindOf(error)}`,
          );
        }
      }
      await this.store.revoke(connection.id, {
        reason: 'USER_DELETED',
        deleted: false,
        at: this.clock.now(),
      });
    }
    // 새 연결 길이 없는 플랫폼의 연결은 플랫폼에 해제를 알릴 길이 없으니 우리 쪽 토큰만 지운다.
    await this.store.revokeAllForCreator(userId, 'USER_DELETED');
  }

  // 지금 지표를 읽을 수 있는 플랫폼. 재연결이 필요한 연결은 연결 없음으로 본다(설계 B3).
  async activePlatforms(
    creatorId: string,
  ): Promise<ReadonlySet<ConnectPlatform>> {
    const rows = await this.store.listLive(creatorId);
    return new Set(
      rows.filter((r) => r.status === 'ACTIVE').map((r) => r.platform),
    );
  }

  // 포트폴리오 가져오기·팔로워 갱신(instagram 모듈)이 쓰는 인스타그램 토큰. 갱신 기준 안이면 먼저 갱신하고 연다.
  // 연결이 없거나 ACTIVE가 아니거나 열 수 없으면 null이다: 부르는 쪽은 "연결 없음"으로 다룬다.
  // 토큰은 반환값으로만 나가고, 실패 로그에는 종류만 남긴다.
  async openInstagramAccessToken(creatorId: string): Promise<string | null> {
    const live = await this.store.findLive(creatorId, 'INSTAGRAM');
    if (live === null || live.status !== 'ACTIVE') return null;
    try {
      if ((await this.ensureFresh(live.id)) === 'RECONNECT') return null;
      // 갱신이 토큰을 바꿨을 수 있어 다시 읽는다.
      const connection = await this.store.findLiveById(live.id);
      if (
        connection === null ||
        connection.status !== 'ACTIVE' ||
        connection.accessTokenEnc === null
      ) {
        return null;
      }
      return this.secretBox.open(connection.accessTokenEnc);
    } catch (error) {
      this.logger.warn(
        `인스타그램 토큰을 열지 못했어요. platform=INSTAGRAM kind=${
          error instanceof SnsReadFailedError ? error.kind : kindOf(error)
        }`,
      );
      return null;
    }
  }

  // 포트폴리오 가져오기(instagram 모듈)가 openInstagramAccessToken으로 받은 토큰을 인스타그램이 거절했을 때 부른다.
  // 제출의 소유 확인처럼 다음 요청부터 "다시 연결"로 안내되게 NEEDS_RECONNECT로 둔다.
  // 그사이 갱신·재연결로 토큰이 바뀌었으면 멀쩡한 연결이라 표시하지 않는다(받은 토큰과 지금 토큰이 같을 때만).
  async markInstagramTokenRejected(
    creatorId: string,
    rejectedAccessToken: string,
  ): Promise<void> {
    const live = await this.store.findLive(creatorId, 'INSTAGRAM');
    if (
      live === null ||
      live.status !== 'ACTIVE' ||
      live.accessTokenEnc === null
    ) {
      return;
    }
    let current: string;
    try {
      current = this.secretBox.open(live.accessTokenEnc);
    } catch {
      return;
    }
    if (current !== rejectedAccessToken) return;
    await this.markNeedsReconnect(live.id, {
      accessTokenEnc: live.accessTokenEnc,
      refreshTokenEnc: live.refreshTokenEnc,
    });
  }

  // 읽기 직전에 부른다. 기준 안이거나 force면 갱신해 새 토큰을 저장한다. 호출한 쪽은 'OK'면 연결을 다시 읽어 쓴다.
  // 다른 작업이 먼저 갱신했을 수 있어 저장은 잠금 대신 조건부 저장이고(설계 Ruling 13), 진 쪽은 그 토큰을 쓴다.
  async ensureFresh(
    connectionId: string,
    opts: { force?: boolean } = {},
  ): Promise<EnsureFreshResult> {
    const connection = await this.store.findLiveById(connectionId);
    if (connection === null || connection.status !== 'ACTIVE') {
      return 'RECONNECT';
    }
    const now = this.clock.now();
    if (opts.force !== true && !this.needsRefresh(connection, now)) {
      return 'OK';
    }

    const tokens = this.tryOpenTokens(connection);
    if (tokens === null) {
      // 키가 없거나 값이 변조·다른 키로 봉한 운영 설정 오류라 "재연결"로 삼키지 않는다(1단계 openConnection과 같다).
      this.logger.error(
        `토큰을 열 수 없어요. platform=${connection.platform} kind=UNKNOWN`,
      );
      throw new SnsReadFailedError('UNKNOWN');
    }

    let next: SnsTokenSet;
    try {
      next = await this.connect.refresh(connection.platform, tokens);
    } catch (error) {
      return this.afterRefreshFailure(connection, error, now);
    }

    // 새 값이 없으면(스레드는 refresh token이 없다) 있던 값을 그대로 둔다.
    const saved = await this.store.saveRefreshed(
      connection.id,
      {
        accessTokenEnc: connection.accessTokenEnc,
        refreshTokenEnc: connection.refreshTokenEnc,
      },
      {
        accessTokenEnc: this.secretBox.seal(next.accessToken),
        refreshTokenEnc:
          next.refreshToken === null
            ? connection.refreshTokenEnc
            : this.secretBox.seal(next.refreshToken),
        accessExpiresAt: next.accessExpiresAt,
        refreshExpiresAt:
          next.refreshToken === null
            ? connection.refreshExpiresAt
            : next.refreshExpiresAt,
      },
    );
    if (saved) return 'OK';
    // 다른 작업이 먼저 갱신해 저장했다. 우리 새 토큰은 버리고 그 토큰을 쓰게 한다.
    return (await this.isStillActive(connection.id)) ? 'OK' : 'RECONNECT';
  }

  // 하루 작업의 본문. 한 연결이 실패해도 나머지는 계속한다.
  async refreshDue(): Promise<void> {
    const now = this.clock.now().getTime();
    const due = await this.store.findDueForRefresh({
      accessBefore: {
        INSTAGRAM: new Date(now + REFRESH_WINDOW_MS.INSTAGRAM),
        TIKTOK: new Date(now + REFRESH_WINDOW_MS.TIKTOK),
        THREADS: new Date(now + REFRESH_WINDOW_MS.THREADS),
      },
      tiktokRefreshBefore: new Date(now + TIKTOK_REFRESH_TOKEN_WINDOW_MS),
    });
    for (const { id } of due) {
      try {
        // 대상은 이미 저장소가 골랐다. refresh token 만료가 가까운 연결은 access가 멀쩡해 기준을 다시 보면 건너뛰므로 force다.
        await this.ensureFresh(id, { force: true });
      } catch (error) {
        this.logger.warn(
          `토큰 갱신에 실패했어요. connection=${id} kind=${
            error instanceof SnsReadFailedError ? error.kind : kindOf(error)
          }`,
        );
      }
    }
  }

  // 기록 실패가 정산을 막으면 안 된다(설계 Ruling 15).
  async recordRead(id: string): Promise<void> {
    try {
      await this.store.recordRead(id, this.clock.now());
    } catch (error) {
      this.logger.warn(
        `읽기 기록에 실패했어요. connection=${id} kind=${kindOf(error)}`,
      );
    }
  }

  async recordError(id: string, code: string): Promise<void> {
    try {
      await this.store.recordError(id, code);
    } catch (error) {
      this.logger.warn(
        `오류 기록에 실패했어요. connection=${id} kind=${kindOf(error)}`,
      );
    }
  }

  // 강제 갱신 뒤에도 플랫폼이 토큰을 거절하면 사용자가 다시 연결해야 한다(설계 Ruling 14). 상태를 바꿔 두면 다음 읽기와
  // 제출이 "다시 연결"으로 바로 안내된다. 기록이 실패해도 호출한 쪽의 결과는 그대로라 삼키고 종류만 남긴다.
  // 거절된 토큰으로 읽어 둔 봉한 값(expected)이 저장소에 그대로일 때만 표시한다: 그사이 다른 작업이 갱신했거나
  // 크리에이터가 재연결했으면 멀쩡한 연결이라 덮지 않는다.
  async markNeedsReconnect(
    id: string,
    expected: { accessTokenEnc: string | null; refreshTokenEnc: string | null },
  ): Promise<void> {
    try {
      await this.store.markNeedsReconnectIfUnchanged(id, expected);
    } catch (error) {
      this.logger.warn(
        `재연결 표시에 실패했어요. connection=${id} kind=${kindOf(error)}`,
      );
    }
  }

  // 플랫폼이 보내는 해제·삭제 통지. 서명이 틀리면 ok false(컨트롤러가 401로 바꾼다).
  // 계정이 없어도 같은 ok를 돌려, 어떤 계정이 연결돼 있는지 알려 주지 않는다(설계 Ruling 17).
  async handleCallback(
    platform: ConnectPlatform,
    kind: SnsCallbackKind,
    req: SnsCallbackRequest,
  ): Promise<SnsCallbackResult> {
    const verified = await this.callback.verify(platform, kind, req);
    if (verified === null) return { ok: false };
    const now = this.clock.now();
    const { externalAccountId } = verified;

    if (kind === 'DATA_DELETION') {
      // 살아 있는 연결만이 아니라 먼저 해제된 행(다른 크리에이터 것 포함)까지 지운 것으로 표시한다(soft delete).
      // 빠뜨리면 COMPLETED라 답하고도 그 행이 지워지지 않은 채 남는다. 토큰은 비우고 handle은 남긴다(설계 Ruling 17, Q6 (가)).
      const deleted = await this.store.softDeleteAllForAccount(
        platform,
        externalAccountId,
        now,
      );
      if (deleted === 0) this.warnNoMatch(platform, kind);
    } else {
      const connection = await this.store.findLiveByAccount(
        platform,
        externalAccountId,
      );
      if (connection !== null) {
        await this.store.revoke(connection.id, {
          reason: 'PLATFORM_DEAUTHORIZED',
          deleted: false,
          at: now,
        });
      } else {
        this.warnNoMatch(platform, kind);
      }
      return { ok: true, deletion: null };
    }

    // 처리를 같은 요청에서 끝내므로 요청을 만들 때 이미 완료다. 계정이 없던 경우도 같은 응답을 위해 기록한다.
    const confirmationCode = randomBytes(16).toString('hex');
    await this.store.createDeletionRequest({
      platform,
      externalAccountId,
      confirmationCode,
      completedAt: now,
    });
    return {
      ok: true,
      deletion: {
        url: `${this.publicBaseUrl()}/sns/data-deletion/${confirmationCode}`,
        confirmationCode,
      },
    };
  }

  // 서명이 맞는 콜백이 어느 연결과도 맞지 않았다. 콜백의 계정 id가 우리가 저장한 id와 같은 종류인지(설계 10장 [확인 필요] 2번)
  // 운영에서 확인할 흔적이다. 응답은 그대로 ok이고(계정 유무를 알리지 않는다), 계정 id는 개인정보라 남기지 않는다.
  private warnNoMatch(platform: ConnectPlatform, kind: SnsCallbackKind): void {
    this.logger.warn(
      `콜백과 맞는 연결이 없어요. platform=${platform} callback=${kind} kind=NO_MATCH`,
    );
  }

  async deletionStatus(code: string): Promise<'COMPLETED' | 'PENDING' | null> {
    const request = await this.store.findDeletionRequest(code);
    if (request === null) return null;
    return request.completedAt === null ? 'PENDING' : 'COMPLETED';
  }

  // 갱신 실패를 가른다. 만료 오류는 경쟁에서 진 것일 수 있어 다시 읽어 본 뒤에야 재연결로 본다.
  private async afterRefreshFailure(
    connection: LiveSnsConnection,
    error: unknown,
    now: Date,
  ): Promise<EnsureFreshResult> {
    if (isPortError(error, SnsTokenExpiredError)) {
      // 틱톡은 갱신하면 옛 refresh token이 즉시 무효라, 동시에 갱신한 두 작업 중 늦은 쪽이 이 오류를 받는다.
      // 저장된 토큰이 읽을 때와 달라졌으면 먼저 끝난 쪽이 새 토큰을 저장한 것이라 재연결이 아니다.
      // 갱신 토큰이 없는 플랫폼은 refresh 쪽이 늘 null이라 access 비교만으로 갈린다.
      const again = await this.store.findLiveById(connection.id);
      if (again === null || again.status !== 'ACTIVE') return 'RECONNECT';
      if (
        again.accessTokenEnc !== connection.accessTokenEnc ||
        again.refreshTokenEnc !== connection.refreshTokenEnc
      ) {
        return 'OK';
      }
      // 다시 읽은 뒤 표시하기 전에 이긴 쪽이 저장했거나 크리에이터가 재연결할 수 있어, 읽은 토큰이 그대로일 때만 표시한다.
      // (이긴 쪽의 저장이 이 표시보다 늦으면 saveRefreshed가 ACTIVE로 되돌린다.)
      const marked = await this.store.markNeedsReconnectIfUnchanged(
        connection.id,
        {
          accessTokenEnc: connection.accessTokenEnc,
          refreshTokenEnc: connection.refreshTokenEnc,
        },
      );
      if (!marked) {
        return (await this.isStillActive(connection.id)) ? 'OK' : 'RECONNECT';
      }
      this.logger.warn(
        `갱신이 거절돼 재연결이 필요해요. platform=${connection.platform} kind=TOKEN_EXPIRED`,
      );
      return 'RECONNECT';
    }

    const kind: SnsReadFailedKind = isPortError(error, SnsRateLimitedError)
      ? 'RATE_LIMITED'
      : 'UNKNOWN';
    this.logger.warn(
      `토큰 갱신에 실패했어요. platform=${connection.platform} kind=${kindOf(error)}`,
    );
    await this.recordError(connection.id, kind);
    // 일시 오류라도 지금 토큰이 아직 유효하면 읽을 수 있다.
    const stillValid =
      connection.accessExpiresAt === null ||
      connection.accessExpiresAt.getTime() > now.getTime();
    if (stillValid) return 'OK';
    throw new SnsReadFailedError(
      kind,
      typeof error === 'object' && error !== null
        ? (error as { name?: string }).name
        : undefined,
    );
  }

  private needsRefresh(connection: LiveSnsConnection, now: Date): boolean {
    if (connection.accessExpiresAt === null) return false;
    return (
      connection.accessExpiresAt.getTime() - now.getTime() <
      REFRESH_WINDOW_MS[connection.platform]
    );
  }

  private async isStillActive(id: string): Promise<boolean> {
    const again = await this.store.findLiveById(id);
    return again !== null && again.status === 'ACTIVE';
  }

  // 봉한 토큰을 열어 포트에 넘길 모양으로 만든다. 열 수 없으면(키 없음·변조·다른 키) null이고, 이유는 알리지 않는다.
  private tryOpenTokens(connection: LiveSnsConnection): SnsTokenSet | null {
    if (connection.accessTokenEnc === null) return null;
    try {
      return {
        accessToken: this.secretBox.open(connection.accessTokenEnc),
        refreshToken:
          connection.refreshTokenEnc === null
            ? null
            : this.secretBox.open(connection.refreshTokenEnc),
        accessExpiresAt: connection.accessExpiresAt,
        refreshExpiresAt: connection.refreshExpiresAt,
      };
    } catch {
      return null;
    }
  }

  // 그 플랫폼 형식의 협업이 결제를 기다리거나 돈이 묶여 있으면 연결을 풀거나 바꿀 수 없다(설계 B1).
  // 조회수 수당이 없는 고정 현금 협업도 막는다: 돈이 묶인 채 제출 소유 확인이 끊기면 안 된다.
  private async assertNoInProgress(
    userId: string,
    platform: ConnectPlatform,
    message: string,
  ): Promise<void> {
    const rows =
      await this.collaborations.listStagesWithTermsForCreator(userId);
    const blocked = rows.some(
      (c) =>
        (c.stage === 'AWAITING_PAYMENT' || isMoneyHeld(c.kind, c.stage)) &&
        this.platformOfTerms(c.terms) === platform,
    );
    if (blocked) throw new AppError('CONFLICT', message);
  }

  private assertOpen(platform: ConnectPlatform): void {
    if (!this.gate.isOpen(platform)) throw new AppError('CONFLICT', MSG_CLOSED);
  }

  // 협업 조건 사본의 콘텐츠 형식이 올라가는 플랫폼. 읽을 수 없는 사본은 어느 플랫폼인지 알 수 없어 "이 플랫폼이 아님"으로 본다.
  // 그래도 조용히 넘기면 막아야 할 협업을 놓칠 수 있어 한 줄 남긴다(조건 내용은 싣지 않는다).
  private platformOfTerms(terms: unknown): string | null {
    try {
      return platformOfFormat(readTerms(terms).format);
    } catch {
      this.logger.warn('협업 조건 사본을 읽지 못했어요. kind=TERMS_UNREADABLE');
      return null;
    }
  }

  private async assertCreator(userId: string): Promise<void> {
    if ((await this.users.getRole(userId)) !== 'CREATOR') {
      throw new AppError('FORBIDDEN', '크리에이터 계정만 쓸 수 있어요.');
    }
  }

  // state 서명과 PKCE가 쓰는 키. 토큰을 봉하는 키(SNS_TOKEN_KEY)와 같은 뿌리이므로 둘 다 갖춰져 있어야 연결을 시작·완료한다.
  private stateKey(): Buffer {
    const raw = this.config.get<string>('SNS_TOKEN_KEY');
    const key = raw ? Buffer.from(raw, 'base64') : null;
    if (
      key === null ||
      key.length !== STATE_KEY_BYTES ||
      !this.secretBox.isConfigured()
    ) {
      this.logger.error(
        'SNS_TOKEN_KEY가 없거나 올바르지 않아요. kind=NOT_CONFIGURED',
      );
      throw new AppError('INTERNAL', MSG_NOT_CONFIGURED);
    }
    return key;
  }

  private publicBaseUrl(): string {
    const value = this.config.get<string>('API_PUBLIC_BASE_URL');
    return typeof value === 'string' ? value.replace(/\/+$/, '') : '';
  }
}
