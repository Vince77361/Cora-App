import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hasViewPay, readTerms } from '../../accounts/stores/reward-terms';
import { StoresService } from '../../accounts/stores/stores.service';
import { Clock } from '../../core/common/clock';
import { countUnitOf } from '../../core/common/count-unit';
import { kstDateString } from '../../core/common/kst';
import { OperatorAlertPort } from '../../core/integrations/operator-alert/operator-alert.port';
import { mapLinkOf } from '../../core/integrations/place-search/naver-place.mapper';
import { WindowCounterStore } from '../../core/redis/window-counter-store';
import { PlaceLinksService } from '../../matching/place-links/place-links.service';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import {
  fingerprintOf,
  isAllowedDestination,
  isPlaceId,
  isTrackingCode,
  newTrackingCode,
  rateKeyOf,
  shouldCount,
} from './click-rules';
import { TrackingLinksRepository } from './tracking-links.repository';

// 개발·시험에서 TRACKING_FINGERPRINT_KEY가 없을 때 쓰는 고정 값. 공개된 값이라 운영에서는 절대 쓰지 않는다
// (운영은 env 검증이 키가 없으면 시작을 거부하고, 아래에서도 한 번 더 던진다).
const DEV_FINGERPRINT_KEY = 'cora-dev-only-tracking-fingerprint-key-0000';

// 한 IP가 이 경로를 누를 수 있는 횟수. 넘으면 세지 않고 가게로만 보낸다.
const CLICKS_PER_IP_PER_MINUTE = 60;
// 세는 후보가 아닌 요청(모르는 code, 로봇, HEAD)까지 모두 합친 IP당 분당 상한. DB를 읽기 전에 막아 공개 경로가 남용되지 않게 한다.
const REQUESTS_PER_IP_PER_MINUTE = 600;
const MINUTE_MS = 60_000;
// 발급할 때 code가 겹치면(62^10이라 사실상 없다) 새로 뽑는 횟수.
const CODE_ATTEMPTS = 5;
const WARN_INTERVAL_MS = 60_000;
// 측정 기간에 클릭을 세는 단계. 멈춤(HALTED)·환급·정산 뒤는 세지 않는다.
const COUNTING_STAGE = 'COUNTING';

type WarnKind = 'rate-limit' | 'click-save' | 'lookup';

export type VisitResult =
  | { kind: 'REDIRECT'; url: string }
  | { kind: 'UNKNOWN' }
  // 모든 요청의 IP당 상한을 넘었다. DB를 읽지 않았으므로 행선지를 알 수 없어 컨트롤러가 429로 답한다.
  | { kind: 'LIMITED' };

export type VisitInput = {
  method: string;
  ip: string;
  userAgent: string | null;
};

// 블로그 협업의 추적 링크. 다른 모듈은 이 서비스만 쓴다(정산은 cumulativeClicks, 정리 작업은 purgeClicksBefore).
@Injectable()
export class TrackingLinksService {
  private readonly logger = new Logger(TrackingLinksService.name);
  // 경고 종류마다 1분에 한 번만 남긴다(한 종류가 다른 종류의 경고를 가리지 않게 따로 센다).
  private readonly lastWarnAtMs = new Map<WarnKind, number>();

  constructor(
    private readonly links: TrackingLinksRepository,
    private readonly collaborations: CollaborationsRepository,
    private readonly stores: StoresService,
    private readonly placeLinks: PlaceLinksService,
    private readonly counter: WindowCounterStore,
    private readonly clock: Clock,
    private readonly config: ConfigService,
    private readonly operatorAlert: OperatorAlertPort,
  ) {}

  // 결제가 끝나 협업이 시작될 때 부른다. 블로그이고 클릭 수당이 있을 때만 만들고, 이미 있으면 그대로 둔다(여러 번 불러도 한 번만 생긴다).
  async issueFor(collaborationId: string): Promise<void> {
    const collaboration = await this.collaborations.findById(collaborationId);
    if (!collaboration) return;
    const terms = readTerms(collaboration.terms);
    if (countUnitOf(terms.format) !== 'CLICK' || !hasViewPay(terms)) return;
    if (await this.links.findByCollaboration(collaborationId)) return;
    if (!collaboration.storeId) {
      await this.linkNotMade(
        collaborationId,
        `가게가 없는 협업이라 추적 링크를 만들지 못했어요. collaboration=${collaborationId}`,
      );
      return;
    }
    const destinationUrl = await this.destinationFor(collaboration.storeId);
    if (destinationUrl === null) {
      await this.linkNotMade(
        collaborationId,
        `가게를 읽지 못해 추적 링크를 만들지 못했어요. collaboration=${collaborationId}`,
      );
      return;
    }
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
      const code = newTrackingCode();
      const created = await this.links.create({
        collaborationId,
        code,
        destinationUrl,
        createdAt: this.clock.now(),
      });
      if (created) {
        this.logger.log(
          `추적 링크를 만들었어요. collaboration=${collaborationId} code=${code.slice(0, 4)}…`,
        );
        return;
      }
      // 같은 협업의 링크가 그사이 생겼다면(동시 발급) 그대로 두고 끝낸다. 아니면 code가 겹친 것이라 다시 뽑는다.
      if (await this.links.findByCollaboration(collaborationId)) return;
    }
    throw new Error('추적 링크 code를 정하지 못했어요.');
  }

  // 링크를 만들지 못하면 크리에이터는 수당 0원이고 사장님은 상한 전액을 환급받는데 둘 다 이유를 모른다.
  // 그래서 로그만 남기지 않고 운영자에게도 알린다. 알림 전달이 실패해도 결제 뒤 흐름은 막지 않는다.
  private async linkNotMade(
    collaborationId: string,
    logLine: string,
  ): Promise<void> {
    this.logger.warn(logLine);
    try {
      await this.operatorAlert.alert({
        subject: '블로그 협업의 추적 링크를 만들지 못했어요. 확인해 주세요.',
        body: `협업 ID: ${collaborationId}\n링크가 없으면 클릭 수당이 0원으로 정산돼요.`,
      });
    } catch (error) {
      this.logger.error(
        `추적 링크 실패 알림을 보내지 못했어요. collaboration=${collaborationId} ${errorName(error)}`,
      );
    }
  }

  // 크리에이터에게 보여 줄 링크. 링크가 없거나 서버의 공개 주소가 없으면 null이다.
  async urlFor(collaborationId: string): Promise<string | null> {
    const link = await this.links.findByCollaboration(collaborationId);
    if (!link) return null;
    const raw = this.config.get<string>('API_PUBLIC_BASE_URL');
    const base = typeof raw === 'string' ? raw.replace(/\/+$/, '') : '';
    return base === '' ? null : `${base}/t/${link.code}`;
  }

  // 블로그 글에 링크가 들어 있는지 찾을 때 쓸 code. 링크가 없는 협업은 null이다(그러면 찾지 않는다).
  async trackingCodeFor(collaborationId: string): Promise<string | null> {
    return (
      (await this.links.findByCollaboration(collaborationId))?.code ?? null
    );
  }

  // until까지 센 클릭 수(같은 기기는 하루 한 번). 정산이 조회수 자리에 넣는다. 링크가 없으면 0이다.
  cumulativeClicks(collaborationId: string, until: Date): Promise<number> {
    return this.links.countClicks(collaborationId, until);
  }

  // 정산이 끝난 지 30일 지난 협업들의 클릭 행을 지운다(지문은 개인정보 보관 기간 안에만 둔다). 지운 수를 돌려준다.
  purgeClicksBefore(collaborationIds: string[]): Promise<number> {
    return this.links.deleteClicks(collaborationIds);
  }

  // GET /t/:code. 알 수 없는 code가 아니면 세는지와 상관없이 늘 가게로 보낸다.
  async visit(code: string, input: VisitInput): Promise<VisitResult> {
    const now = this.clock.now();
    // 어떤 요청이든 DB를 읽기 전에 IP당 분당 600회를 먼저 본다. 저장소가 닿지 않으면 통과시킨다.
    if (
      !(await this.underRateLimit(
        input.ip,
        now,
        'any',
        REQUESTS_PER_IP_PER_MINUTE,
      ))
    ) {
      return { kind: 'LIMITED' };
    }
    if (!isTrackingCode(code)) return { kind: 'UNKNOWN' };
    let link: Awaited<ReturnType<TrackingLinksRepository['findByCode']>>;
    try {
      link = await this.links.findByCode(code);
    } catch (error) {
      // DB가 막혀도 읽는 사람에게 500을 주지 않는다: 고정 안내 화면으로 답한다(컨트롤러가 UNKNOWN을 그렇게 보낸다).
      // 로그에는 code 앞 4자와 오류 이름만 남긴다(UA·IP·전체 code는 남기지 않는다).
      this.warnThrottled(
        'lookup',
        `추적 링크를 읽지 못했어요. code=${code.slice(0, 4)}… ${errorName(error)}`,
      );
      return { kind: 'UNKNOWN' };
    }
    if (!link || !isAllowedDestination(link.destinationUrl)) {
      return { kind: 'UNKNOWN' };
    }
    const { submittedAt, countingEndsAt, stage } = link.collaboration;
    const counts = shouldCount({
      method: input.method,
      userAgent: input.userAgent,
      now,
      window:
        submittedAt && countingEndsAt
          ? { start: submittedAt, end: countingEndsAt }
          : null,
      stageCounts: stage === COUNTING_STAGE,
    });
    if (
      counts &&
      (await this.underRateLimit(
        input.ip,
        now,
        'count',
        CLICKS_PER_IP_PER_MINUTE,
      ))
    ) {
      await this.count(link, code, input, now);
    }
    return { kind: 'REDIRECT', url: link.destinationUrl };
  }

  private async count(
    link: { id: string; collaborationId: string },
    code: string,
    input: VisitInput,
    now: Date,
  ): Promise<void> {
    const day = kstDateString(now);
    try {
      await this.links.insertClick({
        trackingLinkId: link.id,
        day: new Date(`${day}T00:00:00.000Z`),
        fingerprint: fingerprintOf(
          this.fingerprintKey(),
          day,
          input.ip,
          input.userAgent ?? '',
        ),
        createdAt: now,
      });
    } catch (error) {
      // 읽는 사람은 늘 가게로 가야 하므로 저장 실패는 삼키고 알리기만 한다. 로그에는 code 앞 4자와 협업 id만 남긴다.
      this.warnThrottled(
        'click-save',
        `클릭을 저장하지 못했어요. collaboration=${link.collaborationId} code=${code.slice(0, 4)}… ${errorName(error)}`,
      );
    }
  }

  // IP당 분당 limit번까지. 저장소에 닿지 못하면 통과시킨다: 같은 기기의 하루 한 번 제한은 DB가 지키고, 닿지 못한다고 크리에이터의 클릭을 버리지 않는다.
  private async underRateLimit(
    ip: string,
    now: Date,
    scope: 'count' | 'any',
    limit: number,
  ): Promise<boolean> {
    try {
      return await this.counter.tryAcquire(
        rateKeyOf(this.fingerprintKey(), ip, scope),
        now.getTime(),
        limit,
        MINUTE_MS,
      );
    } catch (error) {
      this.warnThrottled(
        'rate-limit',
        `추적 링크 요청 한도를 확인하지 못해 통과시켰어요: ${errorName(error)}`,
      );
      return true;
    }
  }

  private fingerprintKey(): string {
    const key = this.config.get<string>('TRACKING_FINGERPRINT_KEY');
    if (typeof key === 'string' && key !== '') return key;
    if (this.config.get<string>('NODE_ENV') === 'production') {
      throw new Error('TRACKING_FINGERPRINT_KEY가 없어요.');
    }
    return DEV_FINGERPRINT_KEY;
  }

  // 만들 때 한 번 정해 고정한다(협업 중에 가게 정보가 바뀌어도 링크는 그대로다).
  // 연결된 네이버 플레이스 ID가 있으면 플레이스 페이지, 없으면 가게 이름·동네로 지도 검색이다.
  private async destinationFor(storeId: string): Promise<string | null> {
    const context = await this.stores.getMapSearchContext(storeId);
    if (!context) return null;
    const placeId = await this.placeLinks.linkedNaverPlaceId(storeId);
    if (placeId !== null && isPlaceId(placeId)) {
      return `https://m.place.naver.com/place/${placeId}`;
    }
    return mapLinkOf(context.name ?? '가게', context.neighborhood);
  }

  private warnThrottled(kind: WarnKind, message: string): void {
    const nowMs = this.clock.now().getTime();
    const last = this.lastWarnAtMs.get(kind);
    if (last !== undefined && nowMs - last < WARN_INTERVAL_MS) return;
    this.lastWarnAtMs.set(kind, nowMs);
    this.logger.warn(message);
  }
}

// 로그에는 오류 이름만 남긴다(메시지에 연결 주소가 들어갈 수 있다).
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}
