import { Injectable, Logger } from '@nestjs/common';
import { OfferEndReason, OfferParty, Prisma, Store } from '@prisma/client';
import { ApplicationsService } from '../applications/applications.service';
import { scheduleSubmissionDeadlineJobs } from '../collaborations/collaboration-jobs';
import {
  DeletionBlockedError,
  MONEY_HELD_MESSAGE,
} from '../../core/account-deletion/account-deletion.participant';
import {
  initialStoreOfferState,
  isMoneyHeld,
  storeInProgressStages,
} from '../collaborations/collaboration-stage';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { Clock } from '../../core/common/clock';
import { PROPOSAL_POLICY } from '../../core/common/collaboration-policy';
import {
  ConversationsService,
  RoomLine,
} from '../conversations/conversations.service';
import { AppError } from '../../core/common/errors/app-error';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { InstagramService } from '../../matching/instagram/instagram.service';
import { SnsConnectionsService } from '../../matching/sns-metrics';
import { SnsPlatformGate } from '../../core/common/sns-platform-gate.service';
import type { ConnectPlatform } from '../../core/integrations/platform-metrics';
import { JobScheduler, OfferJobPayload } from '../../core/jobs/job-scheduler';
import { CollaborationEndingsService } from '../keep/collaboration-endings.service';
import {
  NotificationsService,
  NotifyInput,
} from '../../core/notifications/notifications.service';
import { StoresService } from '../../accounts/stores/stores.service';
import {
  buildBidTerms,
  buildTerms,
  copyOfTerms,
  defaultsOfStore,
} from '../../accounts/stores/reward-terms';
import { UsersService } from '../../accounts/users/users.service';
import { VisibilityService } from '../../accounts/visibility/visibility.service';
import {
  DELIVERY_MIN_LEAD_DAYS,
  deliveryDateFromColumn,
  deliveryLeadOk,
  validateDeliveryDateForVersion,
} from './delivery-date';
import { EndedOfferModel } from './dto/ended-offer.model';
import { OfferConversationModel } from './dto/offer-conversation.model';
import { OfferVersionModel } from './dto/offer-version.model';
import { ProposeVersionDto } from './dto/propose-version.dto';
import { StoreProposalDto } from './dto/store-proposal.dto';
import { ReceivedOfferModel } from './dto/received-offer.model';
import { SendOfferDto } from './dto/send-offer.dto';
import { SentOfferModel } from './dto/sent-offer.model';
import { StoreHomeSummaryModel } from './dto/store-home-summary.model';
import {
  canUndoDecline,
  DECLINE_UNDO_SECONDS,
  needsInstagram,
  paymentDaysLeft,
  type RequiredConnection,
  requiredConnectionFor,
  responseDays,
  storedStatusAt,
  viewForCreator,
  viewForStore,
} from './offer-rules';
import {
  defaultsOfVersion,
  endStatusOf,
  partyOf,
  proposalExtras,
  proposalGroup,
  seenMarkFor,
  termsOfVersion,
  versionModelOf,
} from './proposal-rules';
import {
  InSameTransaction,
  isUniqueViolation,
  latestVersionOf,
  OfferRow,
  OffersRepository,
  OpenOfferBetween,
} from './offers.repository';

// 크리에이터가 지금 쓸 수 있는 연결(requiredConnectionFor의 입력).
type CreatorConnections = {
  instagram: boolean;
  active: ReadonlySet<ConnectPlatform>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

// 오퍼 모듈이 읽는 가게 카드(소유자, 요약, 소개).
type OfferCard = NonNullable<
  Awaited<ReturnType<StoresService['getOfferCard']>>
>;

// 거절마다 다른 키: 같은 오퍼를 되돌렸다 다시 거절해도 옛 작업과 새 작업이 서로 가리지 않는다.
const declineJobKey = (offerId: string, declinedAt: Date): string =>
  `decline:${offerId}:${declinedAt.getTime()}`;

// 판본마다 다른 키: 새 판본이 나오면 새 기한 작업이 올라가고, 옛 판본의 작업은 처리기가 건너뛴다.
const offerExpiryJobKey = (offerId: string, version: number): string =>
  `offer-expiry:${offerId}:${version}`;

// 서비스는 규칙을 복제하지 않는다. 상태·보임·남은 날은 offer-rules의 순수 함수만 쓴다.
@Injectable()
export class OffersService {
  private readonly logger = new Logger(OffersService.name);

  constructor(
    private readonly offers: OffersRepository,
    private readonly users: UsersService,
    private readonly stores: StoresService,
    private readonly applications: ApplicationsService,
    private readonly creators: CreatorsService,
    private readonly collaborations: CollaborationsRepository,
    private readonly conversations: ConversationsService,
    private readonly instagram: InstagramService,
    private readonly notifications: NotificationsService,
    private readonly jobs: JobScheduler,
    private readonly visibility: VisibilityService,
    private readonly clock: Clock,
    private readonly endings: CollaborationEndingsService,
    private readonly snsConnections: SnsConnectionsService,
    private readonly gate: SnsPlatformGate,
  ) {}

  // 검사 순서: 역할 → 내 가게 공개됨 → 나 자신 아님 → 받는 사람 프로필 → 조건 → 기한 지난 오퍼 정리 → 열린 오퍼 중복.
  async send(userId: string, input: SendOfferDto): Promise<SentOfferModel> {
    await this.assertRole(userId, 'STORE', '광고주 계정만 쓸 수 있어요.');
    const store = await this.stores.requireMyStore(userId);
    if (store.status !== 'PUBLISHED') {
      throw new AppError('CONFLICT', '가게를 먼저 공개해 주세요.');
    }
    if (input.creatorId === userId) {
      throw new AppError('CONFLICT', '나에게는 오퍼를 보낼 수 없어요.');
    }
    // 탈퇴한 크리에이터(정리 중 포함)에게는 새 오퍼·방·알림을 만들지 않는다. getSummary는 탈퇴를 보지 않는다(상대 화면 읽기용).
    const creator = await this.creators.getReachableSummary(input.creatorId);
    // 그 업종을 피하는 크리에이터와 탈퇴한 크리에이터는 없는 크리에이터와 같게 404다.
    if (
      !creator ||
      !(await this.visibility.commissionerVisibleTo(store, creator.userId))
    ) {
      throw this.creatorNotFound();
    }
    // 조회수 단가와 상한, 식사권, 사용권을 비우면 가게의 기본 조건으로 채운다.
    const terms = buildTerms(input, defaultsOfStore(store), this.openGate());

    const now = this.clock.now();
    // 합의 납품일은 고를 수 있는 범위 안이어야 한다. 비우면 결제 후 14일이다.
    const deliveryDueDate = input.deliveryDueDate ?? null;
    if (deliveryDueDate) validateDeliveryDateForVersion(deliveryDueDate, now);
    // 기한이 지난 오퍼가 새 오퍼를 막지 않도록, 열린 오퍼를 보기 전에 만료를 저장한다.
    const open = await this.offers.findOpen(store.id, creator.userId, now);
    for (const row of open) {
      const settled = await this.settle(row, now);
      if (settled && this.isOpen(settled, now)) throw this.alreadySent();
    }

    // 지원 연결을 먼저 한다: 동시에 두 번 보내면 진 쪽은 연결할 지원을 못 얻고, 만들기에서 막힌다.
    const applicationId = await this.applications.markOffered(
      store.id,
      creator.userId,
    );
    // 오퍼와 같은 트랜잭션에서 방을 열고 "제안을 보냈어요" 줄을 남긴다(설계 R11). 커밋 뒤에 양쪽 화면으로 밀어 준다.
    const opened: { line?: RoomLine } = {};
    const senderName = store.name || '가게';
    let created: OfferRow | null;
    try {
      created = await this.offers.create(
        {
          storeId: store.id,
          ownerId: userId,
          creatorId: creator.userId,
          applicationId,
          terms,
          deliveryDueDate,
          // 보낸 시각을 DB 기본값이 아니라 Clock으로 정해, 만료 기한과 같은 기준을 쓴다.
          createdAt: now,
          expiresAt: new Date(
            now.getTime() + responseDays('STANDARD') * DAY_MS,
          ),
        },
        async (tx, offerId) => {
          opened.line = await this.openOfferRoom(
            offerId,
            userId,
            senderName,
            tx,
            () => this.creatorNotFound(),
          );
        },
      );
    } catch (error) {
      await this.releaseApplication(applicationId);
      throw error;
    }
    if (!created) {
      // 동시에 보낸 다른 요청이 먼저 만들었다. 우리가 OFFERED로 바꾼 지원을 오퍼 없이 두면
      // 크리에이터가 다시 지원하지 못하므로 APPLIED로 되돌린다.
      await this.releaseApplication(applicationId);
      throw this.alreadySent();
    }

    await this.conversations.announce([opened.line]);
    await this.scheduleExpiry(created.id, 1, created.expiresAt);
    await this.notify({
      userId: creator.userId,
      role: 'CREATOR',
      kind: 'OFFER_RECEIVED',
      // 오퍼는 지금 한 편짜리다(편 수를 고르는 화면이 없다).
      params: { format: terms.format, pieceCount: 1 },
      actor: {
        userId,
        name: store.name ?? '가게',
        photoPath: store.coverPhotoPath,
      },
      target: { kind: 'OFFER_INBOX', id: created.id },
      // 요청이 다시 와도 같은 오퍼에는 알림이 한 번만 간다.
      dedupeKey: `offer-received:${created.id}`,
    });
    return this.toSent(created, creator, now, null);
  }

  // 두 사람 사이의 기한이 지난 열린 오퍼를 만료로 저장한다(정리는 자기 트랜잭션으로 커밋하고, 방 닫기·지원 닫기·화면 알림까지 한다).
  // 빠른 입찰은 예산을 잠그는 트랜잭션을 열기 "전에" 이것을 부른다: 정리를 그 트랜잭션 안에서 하면 예산 잠금을 쥔 채
  // 연결을 하나 더 잡고 커밋 뒤 일까지 기다리게 되어, 입찰이 몰리면 연결 풀이 마르고 트랜잭션이 시간을 넘긴다.
  async settleOpenBetween(
    storeId: string,
    creatorId: string,
    now: Date,
  ): Promise<void> {
    for (const row of await this.offers.findOpen(storeId, creatorId, now)) {
      await this.settle(row, now);
    }
  }

  // 빠른 입찰 오퍼를 만든다(입찰 설계 2장). BidsService가 예산 행을 잠근 같은 트랜잭션(tx) 안에서 부른다:
  // 예산 검사와 오퍼 만들기가 한 줄로 서야 두 입찰이 동시에 같은 남은 예산을 쓰지 못한다.
  // 부르는 순서: settleOpenBetween → $transaction(tx => { 예산 잠금 → 쓴 금액 → createBidOffer(…, tx) }) → afterBidCreated.
  // 역할·공개·받는 사람(후보 조건, 가시성) 검사는 부르는 쪽이 이미 했다. 여기서는 tx 안의 일(열린 오퍼 확인 → 만들기 → 방 열기)만 한다.
  // 지원 표시(markOffered)는 하지 않는다: 입찰은 지원과 무관하게 광고주가 고른 크리에이터에게 간다.
  // 납품일은 없다(결제 후 14일 규칙). 돌려준 line은 커밋 뒤 afterBidCreated에 그대로 넘긴다.
  async createBidOffer(
    input: {
      userId: string;
      store: Store;
      creatorId: string;
      amount: number;
      now: Date;
    },
    tx: Prisma.TransactionClient,
  ): Promise<{ id: string; expiresAt: Date; line: RoomLine | null }> {
    const { userId, store, creatorId, amount, now } = input;
    // 열린 오퍼가 있으면 만들지 않는다. tx의 연결로 읽는다. 부분 유니크 인덱스는 SENT·ACCEPTED만 막아, 아직 되돌릴 수 있는
    // 거절(30초)은 이 확인이 막는다(보통 오퍼 보내기와 같은 기준). 기한이 지났는데 정리되지 않은 오퍼도 여기서 409다:
    // 정리는 부르는 쪽이 트랜잭션 앞에서 settleOpenBetween으로 한다.
    const open = await this.offers.findOpen(store.id, creatorId, now, tx);
    if (open.some((row) => this.isOpen(row, now))) throw this.alreadySent();
    const terms = buildBidTerms(
      defaultsOfStore(store),
      amount,
      this.openGate(),
    );
    const opened: { line?: RoomLine } = {};
    let created: OfferRow;
    try {
      created = await this.offers.createIn(
        {
          storeId: store.id,
          ownerId: userId,
          creatorId,
          applicationId: null,
          terms,
          deliveryDueDate: null,
          kind: 'BID',
          bidAmount: amount,
          createdAt: now,
          expiresAt: new Date(now.getTime() + responseDays('BID') * DAY_MS),
        },
        tx,
        async (inner, offerId) => {
          opened.line = await this.openOfferRoom(
            offerId,
            userId,
            store.name || '가게',
            inner,
            () => this.creatorNotFound(),
          );
        },
      );
    } catch (error) {
      // 읽은 뒤 같은 두 사람 사이에 다른 오퍼가 먼저 생겼다. 위반 뒤의 트랜잭션은 쓸 수 없으니 던져 전체를 되돌린다.
      if (isUniqueViolation(error)) throw this.alreadySent();
      throw error;
    }
    return {
      id: created.id,
      expiresAt: created.expiresAt,
      line: opened.line ?? null,
    };
  }

  // 입찰 트랜잭션이 커밋된 뒤의 일: 방의 "제안을 보냈어요" 줄을 화면에 밀고, 판본 1의 응답 기한 작업을 올리고,
  // 크리에이터에게 보통 오퍼와 같은 OFFER_RECEIVED 알림을 보낸다(입찰 전용 알림은 없다). line은 createBidOffer가 돌려준 값이다.
  async afterBidCreated(
    userId: string,
    store: Store,
    offerId: string,
    line: RoomLine | null,
  ): Promise<SentOfferModel> {
    const now = this.clock.now();
    await this.conversations.announce([line]);
    const row = await this.offers.findForStore(offerId, store.id);
    if (!row) throw this.notFound();
    await this.scheduleExpiry(row.id, 1, row.expiresAt);
    await this.notify({
      userId: row.creatorId,
      role: 'CREATOR',
      kind: 'OFFER_RECEIVED',
      params: { format: this.termsOf(row).format, pieceCount: 1 },
      actor: {
        userId,
        name: store.name ?? '가게',
        photoPath: store.coverPhotoPath,
      },
      target: { kind: 'OFFER_INBOX', id: row.id },
      dedupeKey: `offer-received:${row.id}`,
    });
    const creator = await this.creators.getSummary(row.creatorId);
    if (!creator) throw this.creatorNotFound();
    return this.toSent(row, creator, now, null);
  }

  async listSent(userId: string): Promise<SentOfferModel[]> {
    await this.assertRole(userId, 'STORE', '광고주 계정만 쓸 수 있어요.');
    const store = await this.stores.requireMyStore(userId);
    const now = this.clock.now();
    const rows = await this.settleAll(
      await this.offers.listForStore(store.id),
      now,
    );
    const summaries = await Promise.all(
      rows.map((row) => this.creators.getSummary(row.creatorId)),
    );
    const collaborationIds = await this.collaborationIds(rows);
    const items: SentOfferModel[] = [];
    rows.forEach((row, index) => {
      const creator = summaries[index];
      // 프로필이 지워진 크리에이터는 보여 줄 것이 없어 뺀다.
      if (creator) {
        items.push(
          this.toSent(row, creator, now, collaborationIds.get(row.id) ?? null),
        );
      }
    });
    return items;
  }

  async cancel(userId: string, id: string): Promise<SentOfferModel> {
    await this.assertRole(userId, 'STORE', '광고주 계정만 쓸 수 있어요.');
    const store = await this.stores.requireMyStore(userId);
    const row = UUID.test(id)
      ? await this.offers.findForStore(id, store.id)
      : null;
    if (!row) throw this.notFound();

    const now = this.clock.now();
    const stored = storedStatusAt(row, now);
    if (stored === 'EXPIRED') {
      await this.settle(row, now);
      throw this.expired();
    }
    if (stored !== 'SENT' && stored !== 'ACCEPTED') throw this.alreadyHandled();
    // 받은 제안(크리에이터가 쓴 판본이 최신)은 취소가 아니라 사유를 고르는 종료로 끝낸다.
    if (stored === 'SENT' && row.turn !== 'CREATOR') {
      throw new AppError('CONFLICT', '받은 제안은 종료로 끝내 주세요.');
    }

    // 결제한 뒤(협업이 AWAITING_PAYMENT를 지난 뒤)에는 사장님 혼자 취소할 수 없고 취소 요청을 보내야 한다.
    // 협업이 아직 없는 수락(3번 계획 이전에 수락된 오퍼)은 낼 돈이 없으므로 기존대로 취소된다.
    const collaboration =
      stored === 'ACCEPTED'
        ? await this.collaborations.findByOfferId(row.id)
        : null;
    if (collaboration && collaboration.stage !== 'AWAITING_PAYMENT') {
      throw new AppError('CONFLICT', '결제한 뒤에는 취소 요청을 보내 주세요.');
    }
    // 오퍼 취소와 협업 AWAITING_PAYMENT → CANCELLED를 한 트랜잭션으로 한다.
    // 그사이 결제가 승인돼 협업이 FUNDED가 되었으면 이동이 0행이라 오퍼 취소까지 되돌린다.
    // 협업 없이 끝나는 제안(SENT 취소)은 같은 트랜잭션에서 방을 닫는다. 협업이 있는 방은 닫지 않는다(공통 9장).
    const closed: { line?: RoomLine | null } = {};
    const alongWith = collaboration
      ? (tx: Prisma.TransactionClient) =>
          this.cancelAwaitingPayment(row.id, collaboration.id, tx)
      : async (tx: Prisma.TransactionClient) => {
          closed.line = await this.conversations.closeForOffer(row.id, tx);
        };
    if (!(await this.offers.cancel(row.id, store.id, stored, now, alongWith))) {
      await this.settleLatest(row.id, now);
      // 읽은 뒤 크리에이터가 새 판본을 냈으면 여전히 SENT이고 차례가 가게로 넘어왔다: 받은 제안이라 종료로 끝내야 한다.
      const fresh = await this.offers.findById(row.id);
      if (
        stored === 'SENT' &&
        fresh?.status === 'SENT' &&
        fresh.turn !== 'CREATOR'
      ) {
        throw new AppError('CONFLICT', '받은 제안은 종료로 끝내 주세요.');
      }
      throw this.alreadyHandled();
    }
    await this.conversations.announce([closed.line]);
    await this.closeApplication({ ...row, status: 'CANCELLED' });

    const fresh = await this.offers.findForStore(row.id, store.id);
    const creator = await this.creators.getSummary(row.creatorId);
    if (!fresh || !creator) throw this.notFound();
    return this.toSent(fresh, creator, now, collaboration?.id ?? null);
  }

  // 답을 기다리는 오퍼와 방금 거절해 되돌릴 수 있는 오퍼. 수락한 오퍼는 협업 목록이 보여 준다.
  async listReceived(userId: string): Promise<ReceivedOfferModel[]> {
    await this.assertRole(userId, 'CREATOR', '크리에이터 계정만 쓸 수 있어요.');
    const now = this.clock.now();
    const rows = await this.settleAll(
      await this.offers.listForCreator(userId),
      now,
    );
    const shown = rows.filter(
      (row) =>
        viewForCreator(row, now) === 'WAITING' || canUndoDecline(row, now),
    );
    const collaborationIds = await this.collaborationIds(shown);
    const connected = await this.connectionsOf(userId);
    const cards = new Map<string, Awaited<ReturnType<typeof this.card>>>();
    const items: ReceivedOfferModel[] = [];
    for (const row of shown) {
      if (!cards.has(row.storeId)) {
        cards.set(row.storeId, await this.card(row.storeId));
      }
      const card = cards.get(row.storeId);
      if (card) {
        items.push(
          this.toReceived(
            row,
            card,
            now,
            collaborationIds.get(row.id) ?? null,
            connected,
          ),
        );
      }
    }
    return items;
  }

  // 크리에이터도 사장님도 수락한다(차례인 쪽만). 검사 순서: 내 오퍼(아니면 404) → 역할 → 기한 → 상태 → 판본 번호 → 차례 → 납품일 → 인스타그램.
  // 판본 번호는 읽은 값과 갱신 조건에 모두 걸어, 읽은 뒤 새 판본이 나오면 수락이 0행이 되게 한다.
  // 응답은 받은 오퍼 모양이다. 사장님은 응답의 collaborationId로 결제 화면에 간다.
  async accept(
    userId: string,
    id: string,
    version: number,
  ): Promise<ReceivedOfferModel> {
    const { row, card, party } = await this.requireParty(userId, id);
    const now = this.clock.now();
    const stored = storedStatusAt(row, now);
    if (stored === 'EXPIRED') {
      await this.settle(row, now);
      throw this.expired();
    }
    if (stored !== 'SENT') throw this.alreadyHandled();
    if (version !== row.latestVersion)
      throw this.staleVersion(row.latestVersion);
    // 응답할 차례가 아니면(내가 쓴 판본이 최신이면) 수락할 수 없다.
    if (row.turn !== party) throw this.notYourTurn();
    const terms = this.termsOf(row);
    // 판본은 응답 기한이 7일이라 낼 때의 검사만으로는 수락 때 이미 가까워진 날짜를 막지 못한다. 수락 뒤 결제 기한(3일)과
    // 하루를 더한 4일이 안 남았으면 결제하자마자 환급되는 협업이 생기므로 여기서 막는다. 날짜가 없으면 14일 규칙이라 통과다.
    const deliveryDueDate = deliveryDateFromColumn(
      latestVersionOf(row).deliveryDueDate,
    );
    if (
      !deliveryLeadOk(deliveryDueDate, now, DELIVERY_MIN_LEAD_DAYS * DAY_MS)
    ) {
      throw new AppError(
        'CONFLICT',
        '납품일이 너무 가까워 수락할 수 없어요. 날짜를 바꿔 다시 제안해 주세요.',
      );
    }
    // 조회수 보상은 인스타그램 연결이 있어야 정산이 조회수를 읽을 수 있다. 수락 뒤에 알게 되지 않게 여기서 막는다.
    // 사장님이 수락할 때는 판본을 낸 뒤 크리에이터가 연동을 끊었을 수 있다.
    // 틱톡·스레드는 제출 때 연결 계정으로 소유를 확인하므로 보상 종류와 상관없이 연결이 있어야 한다(설계 Ruling 6).
    // 다시 연결해야 하는 연결(NEEDS_RECONNECT)은 연결 없음으로 본다: 읽을 수 없는 연결로 돈을 묶지 않는다(B3).
    const required = await this.requiredConnectionOf(row.creatorId, terms);
    if (required) {
      throw new AppError(
        'CONFLICT',
        required !== 'INSTAGRAM'
          ? this.connectFirstMessage(required)
          : party === 'CREATOR'
            ? '인스타그램을 연동하면 수락할 수 있어요.'
            : '크리에이터가 인스타그램 연동을 끊어 지금은 수락할 수 없어요.',
      );
    }
    // 수락과 협업 만들기는 한 트랜잭션이다. 식사권만 있는 오퍼는 낼 돈이 없어 결제 기한 없이 바로 FUNDED로 시작한다.
    const initial = initialStoreOfferState(terms, now, deliveryDueDate);
    // 안내 줄에 넣을 수락한 쪽의 이름(크리에이터면 활동 이름, 사장님이면 가게 이름). 트랜잭션 밖에서 읽어 둔다.
    const acceptedByName =
      party === 'CREATOR'
        ? (await this.actorOf(row.creatorId)).name
        : this.storeActor(card).name;
    // 수락 트랜잭션에서 남긴 안내 줄. 커밋 뒤에 양쪽 화면으로 밀어 준다.
    const acceptLine: { roomId?: string; messageId?: string } = {};
    const accepted = await this.offers.accept(
      row.id,
      row.creatorId,
      version,
      now,
      initial.paymentDueAt,
      async (tx) => {
        const created = await this.collaborations.create(
          {
            kind: 'STORE_OFFER',
            stage: initial.stage,
            commissionerId: card.ownerId,
            creatorId: row.creatorId,
            offerId: row.id,
            storeId: row.storeId,
            // 수락된 판본의 조건과 번호를 그대로 사본으로 남긴다.
            terms: copyOfTerms(terms, version, deliveryDueDate),
            settlementMethod: initial.settlementMethod,
            fundedAt: initial.fundedAt,
            submitDueAt: initial.submitDueAt,
            // 수락한 시각을 DB 기본값이 아니라 Clock으로 남긴다(R42).
            createdAt: now,
          },
          tx,
        );
        // 최신 판본이 수락되어 협업이 생기는 이 한 곳에서, 오퍼 때 열린 같은 방에 협업을 붙인다(오퍼 → 협업 → 방 순서).
        // 크리에이터가 수락하든 사장님이 역제안을 수락하든 같다. 수락이 지면 이 트랜잭션이 되돌아가 방에도 협업이 붙지 않는다.
        // 방이 없는 옛 오퍼면 여기서 협업과 오퍼를 함께 가진 방을 만든다.
        const room = await this.conversations.attachCollaboration(
          row.id,
          created.id,
          tx,
        );
        const line = await this.conversations.postSystem(
          room.id,
          'OFFER_ACCEPTED',
          {
            by: party === 'CREATOR' ? 'CREATOR' : 'COMMISSIONER',
            name: acceptedByName,
            // 읽을 때 수락한 사람이 탈퇴했으면 이름을 가리는 데 쓴다(이름은 수락 때의 사본).
            actorUserId: userId,
          },
          tx,
        );
        acceptLine.roomId = room.id;
        acceptLine.messageId = line.id;
      },
    );
    if (!accepted) {
      await this.settleLatest(row.id, now);
      // 읽은 뒤 새 판본이 나와 진 경우는 다시 읽어 STALE_VERSION으로 답한다. 그 밖(기한, 다른 요청)은 이미 처리된 오퍼다.
      const fresh = await this.offers.findById(row.id);
      if (fresh?.status === 'SENT' && fresh.latestVersion !== version) {
        throw this.staleVersion(fresh.latestVersion);
      }
      throw this.alreadyHandled();
    }

    // 커밋 뒤에 안내 줄과 바뀐 방(협업이 붙음)을 양쪽 화면으로 밀어 준다. 안내 줄은 대화 메시지 푸시를 하지 않고, 수락 알림은 아래에서 따로 간다.
    if (acceptLine.messageId && acceptLine.roomId) {
      await this.conversations.publishCreated(acceptLine.messageId);
      await this.conversations.publishUpdated(acceptLine.roomId, 'STATUS');
    }
    // 결제할 것이 있으면 기한에 만료 작업을 올린다. 올리지 못해도 화면은 읽을 때 만료로 맞는다.
    if (initial.paymentDueAt) {
      await this.schedule(
        'payment-due-expiry',
        { offerId: row.id },
        initial.paymentDueAt,
        `payment-due:${row.id}`,
      );
    }
    const collaboration = await this.collaborations.findByOfferId(row.id);
    // 식사권만 있어 바로 FUNDED가 된 협업은 결제 사후 단계를 거치지 않으므로 제출 기한 작업(미제출 환급, 기한 알림)을 여기서 올린다.
    // 올리지 못해도 이미 저장된 수락은 유효하다(결제 기한 작업과 같게 로그만 남긴다).
    if (collaboration && initial.stage === 'FUNDED' && initial.submitDueAt) {
      try {
        await scheduleSubmissionDeadlineJobs(
          this.jobs,
          collaboration.id,
          initial.submitDueAt,
          now,
        );
      } catch (error) {
        this.logger.warn(
          `제출 기한 작업을 올리지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }
    // 이미 저장된 수락은 알림 때문에 500이 되면 안 된다. 상대 이름을 읽지 못해도 알림은 기본 이름으로 보낸다.
    if (party === 'CREATOR') {
      await this.notify(async () => ({
        userId: card.ownerId,
        role: 'STORE',
        kind: 'OFFER_ACCEPTED',
        actor: await this.actorOf(userId),
        // 결제할 것이 있으면 결제 화면으로, 식사권만 있어 바로 FUNDED면 협업 화면으로 보낸다.
        target: {
          kind:
            initial.stage === 'AWAITING_PAYMENT' ? 'PAYMENT' : 'COLLABORATION',
          id: collaboration?.id ?? null,
        },
        dedupeKey: `offer-accepted:${row.id}`,
      }));
    } else {
      // 사장님에게는 알림 대신 응답의 collaborationId로 결제 화면에 간다. 크리에이터는 제안 상세로 보낸다.
      await this.notify({
        userId: row.creatorId,
        role: 'CREATOR',
        kind: 'OFFER_ACCEPTED_BY_STORE',
        actor: this.storeActor(card),
        // 결제할 것이 없어 바로 FUNDED인 판본은 "결제하면 알려드릴게요."를 빼도록 알린다.
        params: initial.stage === 'AWAITING_PAYMENT' ? {} : { noPayment: 1 },
        target: { kind: 'PROPOSAL', id: row.id },
        dedupeKey: `offer-accepted:${row.id}`,
      });
    }
    return this.reload(row.id, card, now, collaboration);
  }

  // 차단: 두 사람 사이의 열린 오퍼를 끝낸다(blockerId가 차단한 사람). 열린 SENT 오퍼를 남기면 차단한 상대의 제안이
  // 제안함에 "응답하기"로 남고, 차단 뒤에 수락으로 대화가 열리기 때문이다(설계 R14).
  // - 답을 기다리는 오퍼(SENT, 기한 전): 차단한 쪽이 사유 BLOCKED로 끝낸 것으로 저장한다. 상태는 제안 종료와 같은 규칙(endStatusOf):
  //   차례인 쪽(받은 쪽)이 차단하면 DECLINED, 최신 판본을 쓴 쪽이 차단하면 CANCELLED. 방은 BLOCKED로 닫고 "제안이 종료됐어요." 줄을 남긴다.
  // - 기한이 이미 지난 SENT: 읽을 때 만료와 같게 EXPIRED로 저장하고 방을 OFFER_ENDED로 닫는다(차단이 끝낸 것이 아니다).
  //   여느 만료(작업·읽을 때)도 알림을 보내지 않으므로 여기서도 보내지 않는다.
  // - 아직 되돌릴 수 있는 거절(DECLINED, 30초 안): 거절이 먼저였으므로 거절을 지금 확정하고(confirmDecline), 확정된 거절과 같이
  //   방을 "제안이 종료됐어요." 줄과 함께 닫고 지원을 닫고, 커밋 뒤에 여느 거절 알림을 보낸다. 되돌리기로 SENT가 되살아나지 않는다.
  // - 결제 전에 수락된 오퍼(ACCEPTED): 지금 규칙 그대로 협업(AWAITING_PAYMENT)과 함께 CANCELLED(사유 없음). 그 방은 협업 방이라
  //   부르는 쪽의 closeBetween이 닫는다. 결제한 뒤의 협업은 부르는 쪽(차단)이 먼저 걸러 내므로 여기서는 건드리지 않는다.
  // 차단 트랜잭션 안에서 부르고, 쌍 → 오퍼 → 협업 → 방 순서는 부르는 쪽이 쌍·오퍼·협업을 먼저 잠가 지킨다.
  // 돌려주는 함수는 커밋 뒤에 부른다: 남긴 줄을 화면에 밀고, 상대에게 여느 종료·거절과 같은 알림을 보낸다
  // (차단이라는 말은 어디에도 없다, 차단한 쪽에는 보내지 않는다).
  // cause가 DELETION이면 회원 탈퇴가 부른 것이다: 같은 규칙으로 끝내되 제안 사유는 NO_REASON, 방 닫힘 사유는 USER_DELETED로 남긴다.
  async endForBlock(
    blockerId: string,
    otherId: string,
    tx: Prisma.TransactionClient,
    cause: 'BLOCK' | 'DELETION' = 'BLOCK',
  ): Promise<() => Promise<void>> {
    const endReason = cause === 'DELETION' ? 'NO_REASON' : 'BLOCKED';
    const roomReason = cause === 'DELETION' ? 'USER_DELETED' : 'BLOCKED';
    const now = this.clock.now();
    const open = await this.offers.listOpenBetween(blockerId, otherId, now, tx);
    const applicationIds: string[] = [];
    const lines: (RoomLine | null)[] = [];
    const endedByBlock: OpenOfferBetween[] = [];
    const declines: { offer: OpenOfferBetween; declinedAt: Date }[] = [];
    const conflict = () =>
      new AppError(
        'CONFLICT',
        '협업의 상태가 바뀌었어요. 잠시 뒤 다시 시도해 주세요.',
      );
    for (const offer of open) {
      if (offer.status === 'DECLINED') {
        const declinedAt = offer.declinedAt as Date;
        if (
          !(await this.offers.confirmDecline(offer.id, declinedAt, now, tx))
        ) {
          throw conflict();
        }
        lines.push(await this.conversations.closeForOffer(offer.id, tx));
        declines.push({ offer, declinedAt });
      } else if (offer.status === 'SENT') {
        if (offer.expiresAt.getTime() <= now.getTime()) {
          if (!(await this.offers.expireUnansweredIn(offer.id, now, tx))) {
            throw conflict();
          }
          lines.push(await this.conversations.closeForOffer(offer.id, tx));
        } else {
          const party: OfferParty =
            offer.creatorId === blockerId ? 'CREATOR' : 'STORE';
          const status = endStatusOf(party, offer.turn);
          if (
            !(await this.offers.endByBlock(
              offer.id,
              party,
              status,
              now,
              tx,
              endReason,
            ))
          ) {
            throw conflict();
          }
          lines.push(
            await this.conversations.closeForOffer(offer.id, tx, roomReason),
          );
          endedByBlock.push(offer);
        }
      } else {
        const collaboration = await this.collaborations.findByOfferId(
          offer.id,
          tx,
        );
        // 협업이 이미 결제 단계를 지났으면 부르는 쪽이 막았다. 끝난 협업의 오퍼는 닫혀 있어 여기까지 오지 않는다.
        if (collaboration && collaboration.stage !== 'AWAITING_PAYMENT') {
          continue;
        }
        const cancelled = await this.offers.cancelOpen(
          offer.id,
          'ACCEPTED',
          tx,
        );
        const moved =
          !collaboration ||
          (await this.cancelAwaitingPayment(offer.id, collaboration.id, tx));
        if (!cancelled || !moved) throw conflict();
      }
      if (offer.applicationId) applicationIds.push(offer.applicationId);
    }
    await this.offers.closeApplications(applicationIds, tx);

    return async () => {
      await this.conversations.announce(lines);
      for (const offer of endedByBlock) {
        const party: OfferParty =
          offer.creatorId === blockerId ? 'CREATOR' : 'STORE';
        await this.notify(async () =>
          this.endedNotice(
            offer,
            offer.store.ownerId,
            party,
            await this.card(offer.storeId),
          ),
        );
      }
      for (const { offer, declinedAt } of declines) {
        // 확정한 거절의 알림은 지금 보낸다. 30초 뒤의 작업은 거절 시각이 달라져 건너뛰므로 지워 둔다(남아도 키가 막는다).
        // 거절 알림 작업과 같이 가게 카드가 없으면(비공개 등) 보내지 않는다.
        const card = await this.card(offer.storeId);
        if (card) await this.notify(() => this.declinedNotice(offer, card));
        await this.cancelJob(declineJobKey(offer.id, declinedAt));
      }
    };
  }

  // 회원 탈퇴: 이 사용자가 한쪽인 열린 제안을 모두 끝낸다(보낸 SENT·결제 전 ACCEPTED 취소, 받은 제안 거절, 지원 닫기).
  // 상대마다 쌍을 잠그고(차단과 같은 순서) 한 트랜잭션에서 끝낸 뒤 커밋 뒤에 상대에게 여느 종료와 같은 알림을 보낸다.
  // 이미 끝난 제안은 건드리지 않아 몇 번 불러도 같다. 돈이 보관 중인 협업은 부르기 전에 탈퇴 요청이 막고, 여기서도 건드리지 않는다.
  async endOpenForDeletedUser(userId: string): Promise<void> {
    const others = await this.offers.listOpenCounterparts(
      userId,
      this.clock.now(),
    );
    for (const otherId of others) {
      const afterCommit = await this.offers.transaction(async (tx) => {
        await this.offers.lockPair(userId, otherId, tx);
        const between = await this.collaborations.lockAndListBetween(
          userId,
          otherId,
          tx,
        );
        // 요청과 작업 시작의 확인 뒤에 상대가 수락·결제했을 수 있다. endForBlock은 결제 단계를 지난 협업을 "부르는 쪽이
        // 걸러 냈다"고 보고 건너뛰므로, 여기서 걸러 멈추지 않으면 돈이 보관된 채 정리와 인증 계정 삭제까지 간다.
        // 던지면 이 쌍의 트랜잭션이 되돌아가 오퍼·방은 그대로 남고, 탈퇴 작업이 BLOCKED로 멈춘다.
        const held = (): never => {
          throw new DeletionBlockedError([
            { blocker: 'MONEY_HELD', message: MONEY_HELD_MESSAGE },
          ]);
        };
        if (between.some((c) => isMoneyHeld(c.kind, c.stage))) held();
        // 결제창이 열려 있으면(60분 안의 대기 결제) 돈이 곧 들어올 수 있다. 차단(safety.block)과 같은 기준으로 막는다.
        // 막지 않으면 협업을 CANCELLED로 닫고 익명화한 뒤에 PG 승인이 와서, 운영자가 손으로 환급해야 한다.
        const now = this.clock.now();
        for (const c of between) {
          if (await this.collaborations.hasOpenPayment(c.id, now, tx)) held();
        }
        return this.endForBlock(userId, otherId, tx, 'DELETION');
      });
      await afterCommit();
    }
  }

  // 새 판본을 낸다(양쪽 모두). 검사 순서: 내 오퍼(아니면 404) → 역할 → 기한 → 상태 → 차례 → 열 개 미만 → 조건 → 인스타그램.
  // 읽은 번호를 갱신 조건에 걸어, 같은 오퍼에 수락과 새 판본이 동시에 와도 하나만 이긴다.
  async proposeVersion(
    userId: string,
    id: string,
    input: ProposeVersionDto,
  ): Promise<OfferVersionModel> {
    const { row, card, party } = await this.requireParty(userId, id);
    // 입찰은 새 판본을 받지 않는다(입찰 설계 B3): 예산이 세는 것은 입찰 금액(= 상한)이라, 판본이 상한을 바꾸면
    // 예산 검사를 다시 해야 하고 2일 기한과 판본마다 다시 세는 기한이 부딪힌다. 할 말은 대화방에서 한다.
    if (row.kind === 'BID') {
      throw new AppError('CONFLICT', '빠른 입찰은 조건을 바꿀 수 없어요.');
    }
    const now = this.clock.now();
    const stored = storedStatusAt(row, now);
    if (stored === 'EXPIRED') {
      await this.settle(row, now);
      throw this.expired();
    }
    if (stored !== 'SENT') throw this.alreadyHandled();
    if (row.turn !== party) throw this.notYourTurn();
    if (row.latestVersion >= PROPOSAL_POLICY.maxVersions) {
      throw new AppError(
        'CONFLICT',
        `판본은 ${PROPOSAL_POLICY.maxVersions}개까지 낼 수 있어요.`,
      );
    }
    const terms = buildTerms(
      input,
      defaultsOfVersion(latestVersionOf(row)),
      this.openGate(),
    );
    // 납품일: 보내지 않으면 앞 판본의 날짜를 이어 가고, null이면 결제 후 14일로 되돌린다. 새로 고른 날짜만 범위를 본다
    // (이어 가는 날짜가 그새 가까워졌으면 수락 때의 검사가 막는다).
    if (input.deliveryDueDate) {
      validateDeliveryDateForVersion(input.deliveryDueDate, now);
    }
    const deliveryDueDate =
      input.deliveryDueDate === undefined
        ? deliveryDateFromColumn(latestVersionOf(row).deliveryDueDate)
        : input.deliveryDueDate;
    // 시리즈는 내 것만 고를 수 있다. 사장님의 판본에는 시리즈가 없어 보지 않는다.
    const series =
      party === 'CREATOR' && input.seriesId
        ? await this.creators.requireMySeries(userId, input.seriesId)
        : null;
    // 조회수 수당이 켜진 판본은 크리에이터가 인스타그램을 연동해야 수락할 수 있다. 사장님의 판본은 크리에이터가 수락할 때 본다.
    if (party === 'CREATOR') {
      await this.assertCreatorConnected(userId, terms);
    }
    const expiresAt = new Date(now.getTime() + responseDays(row.kind) * DAY_MS);
    // 판본과 같은 트랜잭션에서 방에 "판본 {n}을 보냈어요" 줄을 남긴다. 이름은 낸 쪽(가게 이름 또는 활동 이름)이다.
    const authorName =
      party === 'STORE'
        ? this.storeActor(card).name
        : (await this.actorOf(userId)).name;
    const versionLine: { line?: RoomLine | null } = {};
    const created = await this.offers.propose(
      {
        offerId: row.id,
        author: party,
        readVersion: row.latestVersion,
        terms,
        deliveryDueDate,
        ...proposalExtras(party, input, series),
        now,
        expiresAt,
      },
      async (tx) => {
        versionLine.line = await this.conversations.postToOfferRoom(
          row.id,
          'OFFER_VERSION',
          {
            name: authorName,
            actorUserId: userId,
            version: row.latestVersion + 1,
          },
          tx,
        );
      },
    );
    if (!created) {
      await this.settleLatest(row.id, now);
      // 읽은 뒤 수락·종료·기한 만료로 끝났거나, 같은 쪽의 다른 요청이 먼저 새 판본을 냈다.
      const fresh = await this.offers.findById(row.id);
      if (fresh?.status === 'SENT') throw this.notYourTurn();
      throw this.alreadyHandled();
    }

    await this.conversations.announce([versionLine.line]);
    await this.scheduleExpiry(row.id, created.number, expiresAt);
    // 사장님이 냈으면 크리에이터에게 "다시 보냈어요", 크리에이터가 냈으면 사장님에게 "제안했어요".
    const dedupeKey = `offer-version:${row.id}:${created.number}`;
    const target = { kind: 'PROPOSAL', id: row.id } as const;
    if (party === 'STORE') {
      await this.notify({
        userId: row.creatorId,
        role: 'CREATOR',
        kind: 'OFFER_REVISED',
        actor: this.storeActor(card),
        target,
        dedupeKey,
      });
    } else {
      await this.notify(async () => ({
        userId: card.ownerId,
        role: 'STORE',
        kind: 'OFFER_COUNTERED',
        actor: await this.actorOf(userId),
        target,
        dedupeKey,
      }));
    }
    return versionModelOf(created);
  }

  // 크리에이터가 가게 페이지에서 "내 방식으로 제안"을 보낸다. 검사 순서: 역할 → 공개된 가게 → 내 가게 아님 → 프로필 → 열린 오퍼 → 조건 → 시리즈 → 인스타그램.
  // 열린 오퍼가 있고 내 차례면 판본 내기와 같은 길로 다음 판본을 낸다(조건·시리즈·인스타그램 검사는 그 길이 앞 판본을 기준으로 한다).
  // 사장님 차례거나 이미 수락됐으면 409다. 열린 오퍼가 없으면 오퍼를 새로 만든다: 판본 1은 가게의 모집 조건, 판본 2가 이 제안이고 응답할 차례는 사장님이다.
  async proposeToStore(
    userId: string,
    storeId: string,
    input: StoreProposalDto,
  ): Promise<{ offerId: string; version: number }> {
    await this.assertRole(userId, 'CREATOR', '크리에이터 계정만 쓸 수 있어요.');
    const card = UUID.test(storeId) ? await this.card(storeId) : null;
    // 내가 피하는 업종의 가게와 사장님의 이용이 정지된 가게는 없는 가게와 같게 404다.
    if (
      !card ||
      !(await this.stores.isReachable(storeId)) ||
      !(await this.visibility.commissionerVisibleTo(
        { ownerId: card.ownerId, industry: card.summary.industry },
        userId,
      ))
    ) {
      throw this.storeNotFound();
    }
    if (card.ownerId === userId) {
      throw new AppError('CONFLICT', '내 가게에는 제안할 수 없어요.');
    }
    await this.creators.requireProfile(userId);

    const now = this.clock.now();
    // 기한이 지난 오퍼가 막지 않도록, 열린 오퍼를 보기 전에 만료를 저장한다.
    let open: OfferRow | null = null;
    for (const row of await this.offers.findOpen(
      card.summary.id,
      userId,
      now,
    )) {
      const settled = await this.settle(row, now);
      if (settled && this.isOpen(settled, now)) open = settled;
    }
    if (open) {
      // 내 차례인 SENT만 다음 판본으로 이어 간다. 그 밖(사장님 차례, 수락됨, 방금 한 거절)은 진행 중인 제안이다.
      if (open.status !== 'SENT' || open.turn !== 'CREATOR') {
        throw this.alreadyProposed();
      }
      const created = await this.proposeVersion(userId, open.id, input);
      return { offerId: open.id, version: created.number };
    }

    // 새 오퍼: 비운 값은 가게의 모집 조건(판본 1)으로 채운다.
    const storeTerms = card.summary.defaultTerms;
    const terms = buildTerms(input, storeTerms, this.openGate());
    // 모집 조건(판본 1)에는 날짜가 없고, 이 제안(판본 2)만 날짜를 가질 수 있다.
    const deliveryDueDate = input.deliveryDueDate ?? null;
    if (deliveryDueDate) validateDeliveryDateForVersion(deliveryDueDate, now);
    const series = input.seriesId
      ? await this.creators.requireMySeries(userId, input.seriesId)
      : null;
    await this.assertCreatorConnected(userId, terms);

    const expiresAt = new Date(
      now.getTime() + responseDays('STANDARD') * DAY_MS,
    );
    const { idea, principles } = proposalExtras('CREATOR', input);
    // 오퍼와 같은 트랜잭션에서 방을 열고 크리에이터 이름으로 "제안을 보냈어요" 줄을 남긴다(설계 R11).
    const senderName = (await this.actorOf(userId)).name;
    const opened: { line?: RoomLine } = {};
    const created = await this.offers.createFromCreator(
      {
        storeId: card.summary.id,
        ownerId: card.ownerId,
        creatorId: userId,
        storeTerms,
        terms,
        deliveryDueDate,
        idea,
        principles,
        series,
        createdAt: now,
        expiresAt,
      },
      // 지원이 있으면 오퍼 받음으로 잇고 없으면 만든다. 오퍼 만들기와 한 트랜잭션이라 둘이 함께 되돌아간다.
      (tx) => this.applications.linkForProposal(card.summary.id, userId, tx),
      async (tx, offerId) => {
        opened.line = await this.openOfferRoom(
          offerId,
          userId,
          senderName,
          tx,
          () => this.storeNotFound(),
        );
      },
    );
    // 동시에 낸 다른 제안이 먼저 오퍼를 만들었다.
    if (!created) throw this.alreadyProposed();
    await this.conversations.announce([opened.line]);

    await this.scheduleExpiry(created.id, 2, expiresAt);
    await this.notify(async () => ({
      userId: card.ownerId,
      role: 'STORE',
      kind: 'OFFER_COUNTERED',
      actor: await this.actorOf(userId),
      target: { kind: 'PROPOSAL', id: created.id },
      dedupeKey: `offer-version:${created.id}:2`,
    }));
    return { offerId: created.id, version: 2 };
  }

  // 사유를 골라 제안을 끝낸다(양쪽 모두, 되돌릴 수 없다). 최신 판본을 쓴 쪽이 끝내면 CANCELLED, 받은 쪽이 끝내면 DECLINED다.
  async end(
    userId: string,
    id: string,
    reason: OfferEndReason,
  ): Promise<EndedOfferModel> {
    const { row, card, party } = await this.requireParty(userId, id);
    const now = this.clock.now();
    const stored = storedStatusAt(row, now);
    if (stored === 'EXPIRED') {
      await this.settle(row, now);
      throw this.expired();
    }
    if (stored !== 'SENT') throw this.alreadyHandled();
    const status = endStatusOf(party, row.turn);
    // 종료는 되돌릴 수 없어 같은 트랜잭션에서 방을 닫고 "제안이 종료됐어요" 줄을 남긴다(사유는 쓰지 않는다).
    const closed: { line?: RoomLine | null } = {};
    if (
      !(await this.offers.end(
        row.id,
        party,
        status,
        reason,
        row.latestVersion,
        now,
        async (tx) => {
          closed.line = await this.conversations.closeForOffer(row.id, tx);
        },
      ))
    ) {
      await this.settleLatest(row.id, now);
      throw this.alreadyHandled();
    }
    await this.conversations.announce([closed.line]);
    // 끝난 제안의 지원은 바로 닫는다(거절의 30초 되돌리기와 달리 되돌릴 수 없다).
    await this.closeApplication({ ...row, status });
    await this.notify(() => this.endedNotice(row, card.ownerId, party, card));
    return { id: row.id, status, endReason: reason, endedBy: party };
  }

  // 제안 상세의 "대화하기": 이 오퍼의 방을 돌려준다(당사자만, 아니면 404). 멱등이다(오퍼마다 방은 하나).
  // 이 변경 전에 보낸 오퍼에는 방이 없어 여기서 만든다(설계 R13). 이미 협업 없이 끝난 오퍼면 처음부터 읽기만 되는 닫힌 방과
  // "제안이 종료됐어요" 줄로 만든다(끝난 뒤에 생긴 오퍼 방과 같은 모습). 이 변경 전에 수락된 오퍼는 협업에만 붙은 방이 있어 그것을 돌려준다.
  // 오퍼 행을 잠근 뒤 만들어(오퍼 → 방, 수락과 같은 순서) 동시에 수락돼도 방은 하나다.
  async openConversation(
    userId: string,
    id: string,
  ): Promise<OfferConversationModel> {
    const { row } = await this.requireParty(userId, id);
    const now = this.clock.now();
    // 읽을 때 만료와 같은 길로 먼저 저장한다(방이 있으면 이때 닫힌다).
    await this.settle(row, now);
    const collaboration = await this.collaborations.findByOfferId(row.id);
    if (collaboration) {
      const old = await this.conversations.idForCollaboration(collaboration.id);
      if (old) return { conversationId: old };
    }
    const opened: { line?: RoomLine; created?: boolean } = {};
    let conversationId: string;
    try {
      conversationId = await this.offers.withOfferLocked(
        row.id,
        async (tx, locked) => {
          if (!locked) throw this.notFound();
          if (collaboration) {
            return (
              await this.conversations.attachCollaboration(
                row.id,
                collaboration.id,
                tx,
              )
            ).id;
          }
          const ended = this.isFinal(locked, now);
          const { room, created } = await this.conversations.openForOffer(
            row.id,
            tx,
            { ended },
          );
          opened.created = created;
          // 끝난 옛 오퍼의 방은 닫힌 채 만들고 "제안이 종료됐어요." 줄 하나를 단다. 두 사람이 차단한 사이라 방이
          // CLOSED(BLOCKED)로 생겨도 같은 줄을 단다 — 줄이 없으면 보통 끝난 옛 오퍼의 방과 달라 차단이 드러난다.
          if (created && ended && room.status === 'CLOSED') {
            const line = await this.conversations.postSystem(
              room.id,
              'OFFER_ENDED',
              {},
              tx,
            );
            opened.line = {
              roomId: room.id,
              messageId: line.id,
              statusChanged: true,
            };
          }
          return room.id;
        },
      );
    } catch (error) {
      // 잠금으로 막히지 않은 길에서 방이 먼저 생겼다(오퍼마다 방은 하나): 이긴 쪽의 방을 돌려준다.
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.conversations.idForOffer(row.id);
      if (!winner) throw error;
      return { conversationId: winner };
    }
    if (opened.line) {
      await this.conversations.announce([opened.line]);
    } else if (opened.created) {
      await this.conversations.publishUpdated(conversationId, 'STATUS');
    }
    return { conversationId };
  }

  // 작업 큐가 판본의 응답 기한에 부른다. 최신 판본의 작업만 일한다: 그사이 새 판본이 나왔으면(번호가 다르면) 건너뛰고,
  // 수락·종료로 이미 끝났어도 건너뛴다. 읽을 때 만료와 같은 길(settle)을 쓰므로 두 번 돌아도 같다.
  async expireUnanswered(offerId: string, version: number): Promise<void> {
    const row = await this.offers.findById(offerId);
    if (row?.status !== 'SENT' || row.latestVersion !== version) return;
    await this.settle(row, this.clock.now());
  }

  // 받는 쪽이 제안 상세에서 최신 판본을 봤다(설계 6장, R15). 당사자가 아니면 없는 오퍼와 같게 404이고, 당사자에게는 늘 조용히 끝난다.
  // 기록은 제안함과 같은 차례 판정(proposalGroup)에서 "내 차례"인 열린 오퍼의 최신 판본일 때만이다. 앱이 늦게 불러
  // 그사이 새 판본이 나왔거나 끝났으면 기록할 것이 없을 뿐 실패가 아니다. 역할은 보지 않는다: 읽음 표시는 조건을 바꾸지 않는다.
  async markSeen(userId: string, id: string, version: number): Promise<void> {
    const row = UUID.test(id) ? await this.offers.findById(id) : null;
    const card = row ? await this.stores.getPartyCard(row.storeId) : null;
    const party = row && card ? partyOf(row, userId, card.ownerId) : null;
    if (!row || !card || !party) throw this.notFound();
    const now = this.clock.now();
    if (proposalGroup(row, party, now) !== 'MY_TURN') return;
    if (row.latestVersion !== version) return;
    // 읽은 뒤의 경쟁(새 판본·수락·기한)은 조건부 갱신이 다시 걸러 0행이 된다.
    await this.offers.markSeen(row.id, party, version, now);
  }

  // 거절은 누르는 즉시 저장한다. 연결된 지원과 제안 단계 방은 30초가 지나 확정된 뒤(거절 알림 작업, 목록을 읽을 때) 닫는다:
  // 되돌릴 수 있는 동안은 사장님에게 거절이 보이지 않아야 해서 방도 그동안 열어 둔다.
  // 고른 이유는 end_reason에 그대로 담는다(F4). 사장님에게는 제안함이 NO_REASON으로 감춘다(endReasonSeenBy).
  async decline(
    userId: string,
    id: string,
    reason: OfferEndReason,
  ): Promise<ReceivedOfferModel> {
    await this.assertRole(userId, 'CREATOR', '크리에이터 계정만 쓸 수 있어요.');
    const row = await this.requireReceived(userId, id);
    const now = this.clock.now();
    const stored = storedStatusAt(row, now);
    if (stored === 'EXPIRED') {
      await this.settle(row, now);
      throw this.expired();
    }
    if (stored !== 'SENT') throw this.alreadyHandled();
    // 30초 되돌리기 거절은 받은 쪽(크리에이터가 답할 차례)만 쓴다. 내가 쓴 판본의 제안은 종료로 끝낸다.
    if (row.turn !== 'CREATOR') throw this.notYourTurn();
    const card = await this.requireCard(row.storeId);
    if (!(await this.offers.decline(row.id, userId, now, reason))) {
      await this.settleLatest(row.id, now);
      throw this.alreadyHandled();
    }
    // 30초 안에 되돌리지 않으면 사장님에게 알린다. 키에 거절 시각을 넣어, 되돌리기의 취소가 실패해 옛 작업이
    // 남아 있어도 다시 거절한 작업이 그 키에 막히지 않게 한다.
    await this.schedule(
      'decline-notice',
      { offerId: row.id, declinedAt: now.toISOString() },
      new Date(now.getTime() + DECLINE_UNDO_SECONDS * 1000),
      declineJobKey(row.id, now),
    );
    return this.reload(row.id, card, now);
  }

  async undoDecline(userId: string, id: string): Promise<ReceivedOfferModel> {
    await this.assertRole(userId, 'CREATOR', '크리에이터 계정만 쓸 수 있어요.');
    const row = await this.requireReceived(userId, id);
    const now = this.clock.now();
    if (!canUndoDecline(row, now)) {
      throw new AppError(
        'CONFLICT',
        `거절한 뒤 ${DECLINE_UNDO_SECONDS}초가 지나 되돌릴 수 없어요.`,
      );
    }
    const card = await this.requireCard(row.storeId);
    if (!(await this.offers.undoDecline(row.id, userId, card.ownerId, now))) {
      throw this.alreadyHandled();
    }
    // 취소하지 못해 작업이 남아도 처리기가 거절 시각이 다른 옛 작업은 건너뛴다.
    if (row.declinedAt)
      await this.cancelJob(declineJobKey(row.id, row.declinedAt));
    return this.reload(row.id, card, now);
  }

  // 작업 큐가 거절 30초 뒤에 부른다. 작업이 올라갈 때의 거절 시각(declinedAt)이 오퍼의 지금 거절 시각과 같고,
  // 여전히 거절 상태이며 그 거절의 되돌리기 시간이 지났을 때만 알린다(되돌렸다가 다시 거절했으면 옛 작업은 건너뛴다).
  // 알림이 실패하면 던져서 큐가 다시 시도하게 하고, 중복 방지 키가 두 번째 알림을 막는다.
  async sendDeclineNotice(offerId: string, declinedAt: Date): Promise<void> {
    const row = await this.offers.findById(offerId);
    const now = this.clock.now();
    if (!row || row.status !== 'DECLINED' || canUndoDecline(row, now)) return;
    if (row.declinedAt?.getTime() !== declinedAt.getTime()) return;
    // 연결된 지원은 거절이 확정된 지금 닫는다(목록을 읽을 때 닫는 것과 같은 길).
    await this.settle(row, now);
    const card = await this.stores.getOfferCard(row.storeId);
    if (!card) return;
    await this.notifications.notify(await this.declinedNotice(row, card));
  }

  // 작업 큐가 결제 기한에 부른다. 읽을 때 만료와 같은 길(settle)을 쓰므로, 결제를 기다리는 협업이 아니면
  // (결제 승인으로 기한이 지워졌거나 협업이 이미 넘어갔으면) 아무것도 하지 않고, 두 번 돌아도 같다.
  async expireUnpaid(offerId: string): Promise<void> {
    const row = await this.offers.findById(offerId);
    if (row?.status !== 'ACCEPTED') return;
    await this.settle(row, this.clock.now());
  }

  // 결제 승인 트랜잭션이 부른다(3번 계획, 원장 판단 R1). 결제를 기다리던 수락 오퍼의 결제 기한을 지운다.
  // 승인 트랜잭션은 이것을 가장 먼저 불러 오퍼 → 협업 순으로 잠근다(취소·만료와 같은 순서).
  // 오퍼가 이미 만료·취소됐으면 false다 — 호출한 쪽이 트랜잭션을 되돌린다.
  clearPaymentDue(
    offerId: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    return this.offers.clearPaymentDue(offerId, tx);
  }

  // 결제를 만드는 트랜잭션이 가장 먼저 부른다(승인과 같은 오퍼 → 결제 순서). 오퍼 행을 잠가, 이 트랜잭션이 끝날
  // 때까지 취소·만료·승인이 끼어들지 못하게 한다. 이미 ACCEPTED가 아니면 false다.
  lockAcceptedForPayment(
    offerId: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    return this.offers.lockAccepted(offerId, tx);
  }

  // 결제가 승인되면 결제 기한 작업은 필요 없다. 지우지 못해도 처리기가 결제 기한이 없는 오퍼를 건드리지 않으므로 무해하다.
  cancelPaymentDueJob(offerId: string): Promise<void> {
    return this.cancelJob(`payment-due:${offerId}`);
  }

  // 사장님 홈의 숫자 세 개. 목록과 같은 정리를 거친 뒤 센다.
  async getHomeSummary(userId: string): Promise<StoreHomeSummaryModel> {
    await this.assertRole(userId, 'STORE', '광고주 계정만 쓸 수 있어요.');
    const store = await this.stores.requireMyStore(userId);
    const now = this.clock.now();
    const rows = await this.settleAll(
      await this.offers.listForStore(store.id),
      now,
    );
    const views = rows.map((row) => viewForStore(row, now));
    return {
      newApplications: await this.applications.countNew(store),
      sentOffers: views.filter((view) => view === 'WAITING').length,
      // 오퍼가 아니라 협업의 단계로 센다: 결제 대기, 결제함, 조회수 집계 중.
      inProgress: await this.collaborations.countForStore(
        store.id,
        storeInProgressStages,
      ),
    };
  }

  // 새 오퍼의 방을 열고 "{이름}님이 제안을 보냈어요" 줄을 남긴다. 오퍼를 만드는 트랜잭션 안에서 부른다.
  // 차단으로 처음부터 닫힌 방에도 줄은 남는다(차단 사실은 줄로 알리지 않는다).
  // 새 오퍼의 방을 열고 "제안을 보냈어요" 줄을 남긴다. 오퍼 만들기는 두 사람 쌍을 잠근 뒤라(차단과 한 줄), 여기서 차단이 보이면
  // 받는 사람 확인 뒤에 차단이 저장된 것이다: 오퍼를 만들지 않고 받는 사람 확인과 같은 404(hidden)로 되돌린다(차단을 드러내지 않는다).
  // 새 오퍼의 방이 처음부터 닫히는 까닭은 차단뿐이다.
  private async openOfferRoom(
    offerId: string,
    senderUserId: string,
    senderName: string,
    tx: Prisma.TransactionClient,
    hidden: () => AppError,
  ): Promise<RoomLine> {
    const { room } = await this.conversations.openForOffer(offerId, tx);
    if (room.status === 'CLOSED' && room.closedReason === 'BLOCKED') {
      throw hidden();
    }
    const line = await this.conversations.postSystem(
      room.id,
      'OFFER_SENT',
      // 이름은 보낼 때의 사본이다. actorUserId는 읽을 때 그 사람이 탈퇴했으면 이름을 가리려고 함께 남긴다(공통 모델 20장).
      { name: senderName, actorUserId: senderUserId },
      tx,
    );
    return { roomId: room.id, messageId: line.id, statusChanged: true };
  }

  // 결제를 기다리던 협업(AWAITING_PAYMENT)을 오퍼와 같은 트랜잭션에서 CANCELLED로 끝낸다(사장님 취소, 결제 기한 만료, 차단).
  // 결제 전이라 보관함 줄은 생기지 않지만(규칙이 fundedAt 없는 취소를 빈 줄로 처리한다), 끝나는 모든 길을 한 곳으로 모으려고 부른다.
  private async cancelAwaitingPayment(
    offerId: string,
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const moved = await this.collaborations.advanceByOffer(
      offerId,
      'AWAITING_PAYMENT',
      'CANCELLED',
      {},
      tx,
    );
    if (moved) await this.endings.onEnded(collaborationId, tx);
    return moved;
  }

  // 저장된 상태가 지금 시각의 상태와 다르면 그 자리에서 저장하고(조건부), 끝난 오퍼의 지원을 닫는다.
  // 경쟁으로 갱신이 0행이면 무시하고 다시 읽은 값을 쓴다. 지워졌으면 null.
  private async settle(row: OfferRow, now: Date): Promise<OfferRow | null> {
    let current: OfferRow | null = row;
    // 만료 저장과 같은 트랜잭션에서 방을 닫았으면 아래의 "끝난 제안의 방 닫기"를 다시 하지 않는다.
    let roomClosedHere = false;
    const target = storedStatusAt(row, now);
    if (target !== row.status) {
      // 결제를 기다리던 수락 오퍼가 기한을 넘겨 만료되면 연결된 협업도 같은 트랜잭션에서 취소한다(오퍼 → 협업 순).
      // 협업이 이미 결제 대기를 지났으면(결제 승인) 오퍼를 만료하지 않는다. 읽은 뒤 결제가 승인돼
      // 협업 이동이 0행이면 오퍼 만료까지 되돌린다. 협업이 아직 없는 옛 수락은 오퍼만 만료한다.
      let alongWith: InSameTransaction | undefined;
      if (row.status === 'ACCEPTED' && target === 'EXPIRED') {
        const collaboration = await this.collaborations.findByOfferId(row.id);
        if (collaboration && collaboration.stage !== 'AWAITING_PAYMENT') {
          return current;
        }
        if (collaboration) {
          alongWith = (tx) =>
            this.cancelAwaitingPayment(row.id, collaboration.id, tx);
        }
      }
      // 답을 기다리던 제안(SENT)이 기한을 넘겨 만료되면 협업이 없으므로 방을 같은 트랜잭션에서 닫는다(설계 R20).
      // 응답 기한 작업(expireUnanswered)도, 목록·상세·제안함을 읽을 때 만료도 모두 이 길을 거친다.
      // 결제 기한 만료(ACCEPTED → EXPIRED)는 협업이 붙은 방이라 닫지 않는다(공통 9장).
      // 닫을 방(읽어 둔 방이 열려 있고 협업이 없음)이 있을 때만 트랜잭션을 연다: 목록은 오퍼마다 동시에 정리하므로(settleAll)
      // 방 없는 오퍼까지 트랜잭션을 열면 만료가 밀렸을 때 연결 풀이 마른다. 읽은 뒤에 방이 생기는 경쟁은
      // "대화하기"가 잠근 뒤 끝난 오퍼를 닫힌 방으로 만들고, 남은 것은 다음 정리의 closeEndedRoom이 닫는다.
      const closed: { line?: RoomLine | null } = {};
      const closesRoom =
        row.status === 'SENT' &&
        target === 'EXPIRED' &&
        row.conversation?.status === 'OPEN' &&
        row.conversation.collaborationId === null;
      if (closesRoom) {
        alongWith = async (tx) => {
          closed.line = await this.conversations.closeForOffer(row.id, tx);
        };
      }
      if (await this.offers.expire(row.id, row.status, alongWith)) {
        current = { ...row, status: target };
        roomClosedHere = closesRoom;
        await this.conversations.announce([closed.line]);
      } else {
        current = await this.offers.findById(row.id);
      }
    }
    if (!current) return null;
    if (this.isFinal(current, now)) {
      await this.closeApplication(current);
      if (!roomClosedHere) await this.closeEndedRoom(current);
    }
    return current;
  }

  // 끝난 제안의 방이 아직 열려 있으면 닫는다: 30초가 지나 확정된 거절, 그리고 다른 길로 끝났는데 방이 남은 경우를 맞춘다.
  // 읽어 둔 방의 상태로 먼저 걸러 목록을 읽을 때마다 트랜잭션을 열지 않는다. 오퍼 → 방 순서로 잠그고,
  // 방 닫기가 조건부라 여러 읽기가 겹쳐도 종료 줄은 한 번만 남는다. 협업이 붙은 방은 닫지 않는다.
  private async closeEndedRoom(row: OfferRow): Promise<void> {
    const room = row.conversation;
    if (!room || room.status !== 'OPEN' || room.collaborationId !== null) {
      return;
    }
    const line = await this.offers.withOfferLocked(row.id, (tx) =>
      this.conversations.closeForOffer(row.id, tx),
    );
    await this.conversations.announce([line]);
  }

  // 제안함도 읽을 때 만료를 먼저 저장한다(같은 정리 길을 쓴다).
  async settleAll(rows: OfferRow[], now: Date): Promise<OfferRow[]> {
    const settled = await Promise.all(rows.map((row) => this.settle(row, now)));
    return settled.filter((row): row is OfferRow => row !== null);
  }

  // 조건부 갱신이 0행이었을 때, 기한 경쟁으로 뒤처진 저장을 맞춘다.
  private async settleLatest(id: string, now: Date): Promise<void> {
    const fresh = await this.offers.findById(id);
    if (fresh) await this.settle(fresh, now);
  }

  // 더 이상 되살릴 수 없는 오퍼: 만료·취소, 그리고 되돌리기 시간이 지난 거절.
  private isFinal(row: OfferRow, now: Date): boolean {
    const status = storedStatusAt(row, now);
    if (status === 'EXPIRED' || status === 'CANCELLED') return true;
    return status === 'DECLINED' && !canUndoDecline(row, now);
  }

  private isOpen(row: OfferRow, now: Date): boolean {
    // 협업이 끝나 닫힌 오퍼는 ACCEPTED여도 열린 것이 아니다.
    return (
      row.status === 'SENT' ||
      (row.status === 'ACCEPTED' && row.closedAt === null) ||
      canUndoDecline(row, now)
    );
  }

  private async releaseApplication(
    applicationId: string | null,
  ): Promise<void> {
    if (applicationId) await this.applications.reopen(applicationId);
  }

  // 아직 오퍼 받음(OFFERED)인 지원만 닫는다. 이미 닫힌 지원은 부르지 않는다.
  private async closeApplication(row: OfferRow): Promise<void> {
    if (row.applicationId && row.application?.status === 'OFFERED') {
      await this.applications.closeFor(row.applicationId);
    }
  }

  private async requireReceived(userId: string, id: string): Promise<OfferRow> {
    const row = UUID.test(id)
      ? await this.offers.findForCreator(id, userId)
      : null;
    if (!row) throw this.notFound();
    return row;
  }

  // 이 오퍼의 당사자(가게 사장님 또는 크리에이터)를 찾는다. 당사자가 아니면 없는 오퍼와 같게 404다.
  // 당사자이면 지금 역할이 그쪽이어야 한다(아니면 403).
  private async requireParty(
    userId: string,
    id: string,
  ): Promise<{
    row: OfferRow;
    card: OfferCard;
    party: OfferParty;
  }> {
    const row = UUID.test(id) ? await this.offers.findById(id) : null;
    const card = row ? await this.card(row.storeId) : null;
    const party = row && card ? partyOf(row, userId, card.ownerId) : null;
    if (!row || !card || !party) throw this.notFound();
    await this.assertRole(
      userId,
      party,
      party === 'STORE'
        ? '광고주 계정만 쓸 수 있어요.'
        : '크리에이터 계정만 쓸 수 있어요.',
    );
    return { row, card, party };
  }

  private async reload(
    id: string,
    card: OfferCard,
    now: Date,
    // 이미 읽은 협업이 있으면 다시 읽지 않는다.
    known?: { id: string } | null,
  ): Promise<ReceivedOfferModel> {
    const fresh = await this.offers.findById(id);
    if (!fresh) throw this.notFound();
    const collaboration =
      known ?? (await this.collaborations.findByOfferId(fresh.id));
    return this.toReceived(
      fresh,
      card,
      now,
      collaboration?.id ?? null,
      await this.connectionsOf(fresh.creatorId),
    );
  }

  // 오퍼 id → 연결된 협업 id. 협업이 아직 없는(수락 전) 오퍼는 들어 있지 않다.
  private async collaborationIds(
    rows: OfferRow[],
  ): Promise<Map<string, string>> {
    const found = await this.collaborations.mapByOfferIds(
      rows.map((row) => row.id),
    );
    return new Map([...found].map(([offerId, c]) => [offerId, c.id]));
  }

  private card(storeId: string) {
    return this.stores.getOfferCard(storeId);
  }

  private async requireCard(storeId: string) {
    const card = await this.card(storeId);
    if (!card) throw this.notFound();
    return card;
  }

  // 작업을 올리거나 지우지 못해도 이미 저장된 변경은 유효하다. 화면은 읽을 때 계산으로 맞고, 처리기는 오퍼의 현재 상태를 본다.
  private async schedule(
    name: 'decline-notice' | 'payment-due-expiry' | 'offer-response-expiry',
    payload: OfferJobPayload,
    runAt: Date,
    jobKey: string,
  ): Promise<void> {
    try {
      await this.jobs.schedule(name, payload, runAt, jobKey);
    } catch (error) {
      this.logger.warn(
        `오퍼 작업을 올리지 못했어요(${name}): ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 판본의 응답 기한 작업. 가장 새 판본의 기한마다 하나씩 올린다.
  private scheduleExpiry(
    offerId: string,
    version: number,
    runAt: Date,
  ): Promise<void> {
    return this.schedule(
      'offer-response-expiry',
      { offerId, version },
      runAt,
      offerExpiryJobKey(offerId, version),
    );
  }

  private async cancelJob(jobKey: string): Promise<void> {
    try {
      await this.jobs.cancel(jobKey);
    } catch (error) {
      this.logger.warn(
        `오퍼 작업을 지우지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 알림에 넣을 가게. 이름은 가게 이름, 사진은 대표 사진 경로 사본이다.
  private storeActor(card: OfferCard) {
    return {
      userId: card.ownerId,
      name: card.summary.name || '가게',
      photoPath: card.coverPhotoPath,
    };
  }

  // 제안이 끝났을 때 상대에게 가는 알림("…님과의 제안이 종료됐어요."). 제안 종료(end)와 차단(endForBlock)이 이 한 곳을 써야
  // 상대가 둘을 구별하지 못한다(설계 R14). 이름은 끝낸 쪽이다. 가게 카드가 없으면(차단 뒤 비공개 등) 가게 이름 기본값을 쓴다.
  private async endedNotice(
    offer: { id: string; creatorId: string },
    ownerId: string,
    endedBy: OfferParty,
    card: OfferCard | null,
  ): Promise<NotifyInput> {
    const target = { kind: 'PROPOSAL' as const, id: offer.id };
    const dedupeKey = `offer-ended:${offer.id}`;
    if (endedBy === 'CREATOR') {
      return {
        userId: ownerId,
        role: 'STORE',
        kind: 'OFFER_ENDED',
        actor: await this.actorOf(offer.creatorId),
        target,
        dedupeKey,
      };
    }
    return {
      userId: offer.creatorId,
      role: 'CREATOR',
      kind: 'OFFER_ENDED',
      actor: card
        ? this.storeActor(card)
        : { userId: ownerId, name: '가게', photoPath: null },
      target,
      dedupeKey,
    };
  }

  // 확정된 거절을 사장님에게 알린다(거절 알림 작업과 차단이 확정한 거절이 함께 쓴다). 키가 같아 한 번만 간다.
  private async declinedNotice(
    offer: { id: string; creatorId: string },
    card: OfferCard,
  ): Promise<NotifyInput> {
    const actor = (await this.creators.getActor(offer.creatorId)) ?? {
      userId: offer.creatorId,
      name: '크리에이터',
      photoPath: null,
    };
    return {
      userId: card.ownerId,
      role: 'STORE',
      kind: 'OFFER_DECLINED',
      actor,
      target: { kind: 'STORE_SENT_OFFERS', id: null },
      dedupeKey: `decline:${offer.id}`,
    };
  }

  // 알림에 넣을 크리에이터. 프로필이 없거나 읽지 못하면 기본 이름을 쓴다.
  private async actorOf(userId: string) {
    let actor: Awaited<ReturnType<CreatorsService['getActor']>> = null;
    try {
      actor = await this.creators.getActor(userId);
    } catch (error) {
      this.logger.warn(
        `알림에 넣을 크리에이터를 읽지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    return actor ?? { userId, name: '크리에이터', photoPath: null };
  }

  // 알림이 실패해도 이미 저장된 변경은 유효하다. 목록에서 볼 수 있다.
  // 입력을 만드는 일(읽기)이 실패해도 같다. 만들기를 함수로 받아 같은 try 안에서 부른다.
  private async notify(
    input: NotifyInput | (() => Promise<NotifyInput>),
  ): Promise<void> {
    try {
      await this.notifications.notify(
        typeof input === 'function' ? await input() : input,
      );
    } catch (error) {
      this.logger.warn(
        `오퍼 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 오퍼의 조건은 가장 새 판본의 것이다.
  private termsOf(row: OfferRow) {
    return termsOfVersion(latestVersionOf(row));
  }

  private toSent(
    row: OfferRow,
    creator: NonNullable<Awaited<ReturnType<CreatorsService['getSummary']>>>,
    now: Date,
    collaborationId: string | null,
  ): SentOfferModel {
    return {
      id: row.id,
      collaborationId,
      creator,
      terms: this.termsOf(row),
      version: row.latestVersion,
      myTurn: storedStatusAt(row, now) === 'SENT' && row.turn === 'STORE',
      view: viewForStore(row, now),
      paymentDaysLeft: paymentDaysLeft(row, now),
      sentAt: row.createdAt.toISOString(),
      kind: row.kind,
      bidAmount: row.bidAmount,
      ...seenMarkFor(row, 'STORE'),
    };
  }

  private toReceived(
    row: OfferRow,
    card: OfferCard,
    now: Date,
    collaborationId: string | null,
    connected: CreatorConnections,
  ): ReceivedOfferModel {
    const view = viewForCreator(row, now);
    const terms = this.termsOf(row);
    return {
      id: row.id,
      collaborationId,
      store: card.summary,
      storeIntro: card.intro,
      bestShootingTime: card.bestShootingTime,
      terms,
      deliveryDueDate: deliveryDateFromColumn(
        latestVersionOf(row).deliveryDueDate,
      ),
      version: row.latestVersion,
      myTurn: view === 'WAITING' && row.turn === 'CREATOR',
      view,
      receivedAt: row.createdAt.toISOString(),
      kind: row.kind,
      // 가장 새 판본의 응답 기한. 입찰은 받은 때부터 2일, 보통 오퍼는 7일이다.
      respondDueAt: row.expiresAt.toISOString(),
      canUndoDecline: canUndoDecline(row, now),
      // 수락할 수 있는 오퍼(기다리는 중)에만 알린다. 이미 처리된 오퍼에는 해당이 없다.
      needsInstagram:
        view === 'WAITING' && needsInstagram(terms, connected.instagram),
      requiredConnection:
        view === 'WAITING'
          ? requiredConnectionFor(terms, connected, this.gate.openPlatforms())
          : null,
    };
  }

  // 게이트가 열어 둔 플랫폼. 보상 조건을 만드는 buildTerms·buildBidTerms가 닫힌 플랫폼의 조회수 수당을 막는 데 쓴다.
  private openGate(): { openPlatforms: readonly string[] } {
    return { openPlatforms: this.gate.openPlatforms() };
  }

  // 크리에이터의 연결 현황. 인스타그램은 옛 길(instagram_connections), 틱톡·스레드는 지금 읽을 수 있는(ACTIVE) 연결만이다.
  private async connectionsOf(creatorId: string): Promise<CreatorConnections> {
    const [instagram, active] = await Promise.all([
      this.instagram.getConnection(creatorId),
      this.snsConnections.activePlatforms(creatorId),
    ]);
    return { instagram: instagram !== null, active };
  }

  private async requiredConnectionOf(
    creatorId: string,
    terms: Parameters<typeof requiredConnectionFor>[0],
  ): Promise<RequiredConnection | null> {
    return requiredConnectionFor(
      terms,
      await this.connectionsOf(creatorId),
      this.gate.openPlatforms(),
    );
  }

  // 크리에이터가 낸 제안·판본은 연결이 있어야 수락할 수 있으므로 내는 순간에 막는다(수락 때 알게 되지 않게).
  private async assertCreatorConnected(
    creatorId: string,
    terms: Parameters<typeof requiredConnectionFor>[0],
  ): Promise<void> {
    const required = await this.requiredConnectionOf(creatorId, terms);
    if (!required) return;
    throw new AppError(
      'CONFLICT',
      required === 'INSTAGRAM'
        ? '인스타그램을 연동하면 수락할 수 있어요.'
        : this.connectFirstMessage(required),
    );
  }

  private connectFirstMessage(platform: 'TIKTOK' | 'THREADS'): string {
    return platform === 'TIKTOK'
      ? '틱톡 계정을 연결하면 수락할 수 있어요.'
      : '스레드 계정을 연결하면 수락할 수 있어요.';
  }

  private async assertRole(
    userId: string,
    role: 'CREATOR' | 'STORE',
    message: string,
  ): Promise<void> {
    if ((await this.users.getRole(userId)) !== role) {
      throw new AppError('FORBIDDEN', message);
    }
  }

  private alreadySent(): AppError {
    return new AppError('CONFLICT', '이미 보낸 오퍼가 있어요.');
  }

  // 앱이 "이전 판본이라 수락할 수 없어요"를 보여 주고 최신 판본을 다시 불러오게 번호를 함께 준다.
  private staleVersion(latestVersion: number): AppError {
    return new AppError('STALE_VERSION', '이전 판본이라 수락할 수 없어요.', {
      latestVersion,
    });
  }

  private notYourTurn(): AppError {
    return new AppError('CONFLICT', '지금은 상대가 답할 차례예요.');
  }

  private alreadyProposed(): AppError {
    return new AppError('CONFLICT', '이미 진행 중인 제안이 있어요.');
  }

  private alreadyHandled(): AppError {
    return new AppError('CONFLICT', '이미 처리된 오퍼예요.');
  }

  private expired(): AppError {
    return new AppError('CONFLICT', '기한이 지난 오퍼예요.');
  }

  private notFound(): AppError {
    return new AppError('NOT_FOUND', '오퍼를 찾을 수 없어요.');
  }

  // 받는 사람 확인에 걸렸을 때의 답. 차단도 이것과 같은 모양이라야 차단이 드러나지 않는다.
  private creatorNotFound(): AppError {
    return new AppError('NOT_FOUND', '크리에이터를 찾을 수 없어요.');
  }

  private storeNotFound(): AppError {
    return new AppError('NOT_FOUND', '가게를 찾을 수 없어요.');
  }
}
