import { Injectable, Logger } from '@nestjs/common';
import {
  Conversation,
  ConversationStatus,
  Message,
  Prisma,
  UserRole,
} from '@prisma/client';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { StoragePort } from '../../core/integrations/storage/storage.port';
import {
  ConversationUpdatedPayload,
  ConversationUpdateReason,
  RealtimePublisher,
} from '../../core/realtime/realtime-publisher';
import { readTerms } from '../../accounts/stores/reward-terms';
import { StoresService } from '../../accounts/stores/stores.service';
import {
  ConversationCounterpartModel,
  ConversationDetailModel,
  ConversationSummaryModel,
} from './dto/conversation.model';
import {
  ListMessagesQuery,
  MESSAGES_PAGE_MAX,
} from './dto/list-messages.query';
import { MessageModel } from './dto/message.model';
import { SendMessageDto } from './dto/send-message.dto';
import {
  ConversationsRepository,
  isUniqueViolation,
} from './conversations.repository';
import { MessageCreated, MessageEvents } from './message-events';
import { previewOf } from './message-preview';
import {
  offerHeadOf,
  partiesOf,
  Room,
  RoomParties,
  roomSubjectOf,
} from './room-subject';
import {
  renderSystemLine,
  SYSTEM_CODES,
  SystemCode,
  SystemParams,
  SystemViewer,
} from './system-lines';

type Role = 'COMMISSIONER' | 'CREATOR';

const CARD_PREVIEW = '콘텐츠 카드를 보냈어요.';
// 협업 없이 오퍼만 가진 방(제안 단계)의 목록 꼬리 [제안].
const PROPOSING_LABEL = '제안 중';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 읽는 동안 같은 상대·가게를 다시 읽지 않게 모아 둔다(목록 한 번에 한 벌).
interface Lookups {
  creators: Map<string, { name: string; photoUrl: string | null } | null>;
  stores: Map<string, { name: string; photoUrl: string | null } | null>;
}

interface Header {
  counterpart: ConversationCounterpartModel;
  contextLabel: string;
  role: Role;
}

// 한 사람에게 보여 줄 새 메시지. 실시간 전달(message.created)과 푸시에 쓴다.
export interface MessageDelivery {
  userId: string;
  // 알림을 받는 역할(역할이 여럿인 계정에서 앱이 역할을 바꾼 뒤 이동하게 한다).
  role: UserRole;
  isSender: boolean;
  // 이 사람이 방의 알림을 껐는지.
  muted: boolean;
  // 이 사람의 눈으로 만든 메시지(mine, 안내 줄의 문구가 사람마다 다르다).
  message: MessageModel;
  // 푸시 본문. 글은 60자 + …, 콘텐츠 카드는 고정 문구다.
  preview: string;
  // 보낸 사람 이름(푸시 제목). 프로필을 읽어야 해서 푸시를 보낼 때만 부른다.
  senderName(): Promise<string>;
}

export interface MessageDeliveries {
  conversationId: string;
  status: ConversationStatus;
  deliveries: MessageDelivery[];
}

// 트랜잭션 안에서 남긴 안내 줄. 커밋 뒤에 announce로 밀어 준다. statusChanged면 방 자체가 바뀌었다(새 방, 닫힘)고도 알린다.
export interface RoomLine {
  roomId: string;
  messageId: string;
  statusChanged: boolean;
}

const notFound = (): AppError =>
  new AppError('NOT_FOUND', '대화를 찾을 수 없어요.');

// 운영자가 안내 줄을 볼 때의 눈. 어느 사람의 id와도 같지 않아 본인 문구가 나오지 않는다.
// 역할은 MATCHED에서 상대 이름을 고르는 데만 쓰인다(맡긴 쪽 눈 → 크리에이터 이름).
const OPERATOR_VIEWER: SystemViewer = { userId: '', role: 'COMMISSIONER' };

// 대화방과 메시지. 방은 협업 하나 또는 (제안 단계의) 가게 오퍼 하나에 하나이고 참가자(맡기는 쪽, 크리에이터) 둘만 읽고 쓴다.
// 참가자가 아니면 방이 없는 것과 같다(404). 협업 방이든 오퍼 방이든 권한은 참가자 여부 하나로 정한다.
@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    private readonly repository: ConversationsRepository,
    private readonly collaborations: CollaborationsRepository,
    private readonly creators: CreatorsService,
    private readonly stores: StoresService,
    private readonly storage: StoragePort,
    private readonly events: MessageEvents,
    private readonly clock: Clock,
    private readonly realtime: RealtimePublisher,
  ) {}

  // 협업과 같은 트랜잭션에서 방과 참가자 둘을 만든다. 이미 방이 있으면 그것을 돌려준다.
  // 가게 오퍼의 방은 오퍼가 생길 때 openForOffer로 열리고 수락 때 attachCollaboration으로 협업이 붙는다.
  // 두 사람 사이에 차단이 있으면 방은 처음부터 닫힌 방(CLOSED, BLOCKED)이다.
  async openForCollaboration(
    collaborationId: string,
    opts: { status: 'OPEN' },
    tx: Prisma.TransactionClient,
  ): Promise<Conversation> {
    const existing = await this.repository.findByCollaborationId(
      collaborationId,
      tx,
    );
    if (existing) return existing;
    const collaboration = await this.collaborations.findById(
      collaborationId,
      tx,
    );
    if (!collaboration) {
      throw new AppError('NOT_FOUND', '협업을 찾을 수 없어요.');
    }
    const blocked = await this.repository.hasBlockBetween(
      collaboration.commissionerId,
      collaboration.creatorId,
      tx,
    );
    return this.repository.createRoom(
      {
        collaborationId,
        status: blocked ? 'CLOSED' : opts.status,
        requestedById: null,
        closedReason: blocked ? 'BLOCKED' : null,
        memberIds: [collaboration.commissionerId, collaboration.creatorId],
        now: this.clock.now(),
      },
      tx,
    );
  }

  // 가게 오퍼의 방(제안 단계)을 연다. 오퍼를 만드는 트랜잭션 안에서, 또는 옛 오퍼의 "대화하기"에서 오퍼 행을 잠근 뒤에 부른다
  // (잠금 순서 오퍼 → 방). 오퍼마다 방은 하나라(offer_id 유일) 이미 있으면 그것을 돌려준다.
  // 받는 쪽의 "대화 열기" 없이 처음부터 열린 방이다(설계 R11). 두 사람 사이에 차단이 있으면 처음부터 닫힌 방(BLOCKED)이고,
  // 이미 협업 없이 끝난 제안(옛 오퍼의 "대화하기")이면 처음부터 읽기만 되는 닫힌 방(OFFER_ENDED)이다.
  // 안내 줄은 부르는 쪽이 남긴다(보낸 쪽의 이름을 부르는 쪽이 안다).
  async openForOffer(
    offerId: string,
    tx: Prisma.TransactionClient,
    opts: { ended?: boolean } = {},
  ): Promise<{ room: Conversation; created: boolean }> {
    const existing = await this.repository.findByOfferId(offerId, tx);
    if (existing) return { room: existing, created: false };
    const parties = await this.repository.partiesOfOffer(offerId, tx);
    if (!parties) throw new AppError('NOT_FOUND', '오퍼를 찾을 수 없어요.');
    const blocked = await this.repository.hasBlockBetween(
      parties.ownerId,
      parties.creatorId,
      tx,
    );
    const closedReason = blocked
      ? 'BLOCKED'
      : opts.ended
        ? 'OFFER_ENDED'
        : null;
    const room = await this.repository.createRoom(
      {
        collaborationId: null,
        offerId,
        status: closedReason ? 'CLOSED' : 'OPEN',
        requestedById: null,
        closedReason,
        memberIds: [parties.ownerId, parties.creatorId],
        now: this.clock.now(),
      },
      tx,
    );
    return { room, created: true };
  }

  // 오퍼가 수락돼 생긴 협업을 그 오퍼의 방에 붙인다(새 방을 만들지 않는다, 설계 5.1). 수락 트랜잭션 안에서
  // 오퍼 → 협업 → 방 순서로 부르므로 수락이 되돌아가면 붙인 것도 함께 되돌아간다.
  // 방이 없으면(이 변경 전에 보낸 옛 오퍼) 협업과 오퍼를 함께 가진 방을 그때 만든다. 방의 상태는 바꾸지 않는다
  // (차단으로 닫힌 방은 닫힌 채다. 수락은 SENT에서만 되므로 끝난 제안의 닫힌 방에는 붙지 않는다).
  async attachCollaboration(
    offerId: string,
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<Conversation> {
    const now = this.clock.now();
    const existing = await this.repository.findByOfferId(offerId, tx);
    if (existing) {
      if (existing.collaborationId === collaborationId) return existing;
      // 오퍼 행을 잡은 수락 트랜잭션 안이라 다른 협업이 먼저 붙어 있을 수 없다. 붙어 있으면 불변식이 깨진 것이다.
      if (
        !(await this.repository.attachCollaboration(
          existing.id,
          collaborationId,
          now,
          tx,
        ))
      ) {
        throw new AppError(
          'CONFLICT',
          '대화방에 이미 다른 협업이 있어요. 잠시 뒤 다시 시도해 주세요.',
        );
      }
      return { ...existing, collaborationId, updatedAt: now };
    }
    const collaboration = await this.collaborations.findById(
      collaborationId,
      tx,
    );
    if (!collaboration) {
      throw new AppError('NOT_FOUND', '협업을 찾을 수 없어요.');
    }
    const blocked = await this.repository.hasBlockBetween(
      collaboration.commissionerId,
      collaboration.creatorId,
      tx,
    );
    return this.repository.createRoom(
      {
        collaborationId,
        offerId,
        status: blocked ? 'CLOSED' : 'OPEN',
        requestedById: null,
        closedReason: blocked ? 'BLOCKED' : null,
        memberIds: [collaboration.commissionerId, collaboration.creatorId],
        now,
      },
      tx,
    );
  }

  // 협업 없이 끝난 제안(거절·취소·만료·종료·차단)의 방을 닫고 "제안이 종료됐어요." 줄을 남긴다. 오퍼를 끝내는 트랜잭션 안에서
  // 부른다(잠금 순서 오퍼 → 방). 열린 방이 아니거나(이미 닫힘, 차단) 협업이 붙은 방이거나 방이 없으면 아무것도 하지 않는다:
  // 끝나는 길이 겹쳐도 줄은 한 번만 남는다. 남긴 줄은 커밋 뒤에 부르는 쪽이 announce로 밀어 준다.
  // 차단이 끝낸 제안(reason BLOCKED)에도 같은 줄을 남긴다: 차단당한 쪽에게 여느 끝난 제안과 같은 방으로 보여야
  // 차단 사실이 드러나지 않는다(설계 5.3, 닫힌 사유는 응답에 나가지 않는다).
  async closeForOffer(
    offerId: string,
    tx: Prisma.TransactionClient,
    reason: 'OFFER_ENDED' | 'BLOCKED' | 'USER_DELETED' = 'OFFER_ENDED',
  ): Promise<RoomLine | null> {
    const room = await this.repository.findByOfferId(offerId, tx);
    if (!room || room.collaborationId !== null || room.status !== 'OPEN') {
      return null;
    }
    if (
      !(await this.repository.closeOfferRoom(
        room.id,
        reason,
        this.clock.now(),
        tx,
      ))
    ) {
      return null;
    }
    const line = await this.postSystem(room.id, 'OFFER_ENDED', {}, tx);
    return { roomId: room.id, messageId: line.id, statusChanged: true };
  }

  // 오퍼 방에 안내 줄(새 판본 등)을 남긴다. 방이 없는 옛 오퍼면 남기지 않는다("대화하기" 때 방이 생긴다).
  async postToOfferRoom(
    offerId: string,
    code: SystemCode,
    params: SystemParams,
    tx: Prisma.TransactionClient,
  ): Promise<RoomLine | null> {
    const room = await this.repository.findByOfferId(offerId, tx);
    if (!room) return null;
    const line = await this.postSystem(room.id, code, params, tx);
    return { roomId: room.id, messageId: line.id, statusChanged: false };
  }

  async idForOffer(offerId: string): Promise<string | null> {
    return (await this.repository.findByOfferId(offerId))?.id ?? null;
  }

  // 트랜잭션에서 남긴 안내 줄과 방의 변경을 커밋 뒤에 참가자 화면으로 밀어 준다. 전달은 부가 일이라 실패해도 던지지 않는다.
  async announce(lines: (RoomLine | null | undefined)[]): Promise<void> {
    for (const line of lines) {
      if (!line) continue;
      await this.publishCreated(line.messageId);
      if (line.statusChanged) await this.publishUpdated(line.roomId, 'STATUS');
    }
  }

  // 차단: 두 사람 사이의 열려 있거나 요청 중인 방(협업 방과 오퍼 방 모두, 참가자로 찾는다)을 모두 닫는다. 협업과 같은 트랜잭션에서
  // 부르고, 커밋 뒤에 닫은 방마다 publishUpdated를 부른다(안내 줄은 남기지 않는다: 차단 사실은 상대에게 알리지 않는다).
  // 차단이 끝낸 열린 제안의 방은 그 전에 closeForOffer(BLOCKED)가 "제안이 종료됐어요." 줄과 함께 닫아 여기서는 건드리지 않는다.
  closeBetween(
    a: string,
    b: string,
    tx: Prisma.TransactionClient,
  ): Promise<string[]> {
    return this.repository.closeBetween(a, b, this.clock.now(), tx);
  }

  // 차단·신고가 방의 상대와 협업을 알아야 할 때 쓴다. 참가자가 아니면 404다.
  async participantView(
    userId: string,
    id: string,
  ): Promise<{
    id: string;
    // 제안 단계의 오퍼 방은 협업이 없어 null이다. 그런 방의 신고는 돈이 없으므로 아무 협업도 멈추지 않는다(SafetyService.report).
    collaborationId: string | null;
    counterpartId: string;
  }> {
    const room = await this.requireMember(userId, id);
    const other = room.members.find((m) => m.userId !== userId);
    if (!other) throw notFound();
    return {
      id: room.id,
      collaborationId: room.collaborationId,
      counterpartId: other.userId,
    };
  }

  // 신고 대상이 "내 방의 상대"인가.
  isRoomPartner(userId: string, otherId: string): Promise<boolean> {
    if (userId === otherId) return Promise.resolve(false);
    return this.repository.sharesRoom(userId, otherId);
  }

  async idForCollaboration(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<string | null> {
    return (
      (await this.repository.findByCollaborationId(collaborationId, tx))?.id ??
      null
    );
  }

  // 안내 줄을 남긴다. tx를 주면 커밋 전이라 이벤트를 내지 않는다: 부르는 쪽이 커밋 뒤 publishCreated를 부른다.
  // 돌려주는 모델은 보는 사람이 정해지지 않아 맡기는 쪽의 눈으로 만든 문구다(읽을 때는 사람마다 다시 만든다).
  async postSystem(
    conversationId: string,
    code: SystemCode,
    params: SystemParams,
    tx?: Prisma.TransactionClient,
  ): Promise<MessageModel> {
    const row = await this.repository.appendMessage(
      {
        conversationId,
        senderId: null,
        clientId: null,
        kind: 'SYSTEM',
        text: null,
        cardTitle: null,
        cardPhotoPath: null,
        systemCode: code,
        systemParams: params,
        requireOpen: false,
        now: this.clock.now(),
      },
      tx,
    );
    if (!row) throw notFound();
    if (!tx) await this.publishCreated(row.id);
    return this.toMessage(row, { userId: '', role: 'COMMISSIONER' });
  }

  private partiesOf(room: Room): RoomParties {
    return partiesOf(roomSubjectOf(room));
  }

  private roleOf(room: Room, userId: string): UserRole {
    return this.partiesOf(room).creatorId === userId ? 'CREATOR' : 'STORE';
  }

  // 저장된 메시지를 구독자(푸시, 실시간)에게 알린다. 이미 커밋된 메시지에만 부른다.
  // 전달은 부가 일이라 실패해도 던지지 않는다(저장된 메시지와 API 응답은 그대로 유효하다).
  async publishCreated(messageId: string): Promise<void> {
    try {
      const message = await this.repository.findMessage(messageId);
      if (!message) return;
      const room = await this.repository.findWithMembers(
        message.conversationId,
      );
      if (!room) return;
      await this.events.publish({
        conversationId: room.id,
        collaborationId: room.collaborationId,
        message,
        memberIds: room.members.map((m) => m.userId),
      });
    } catch (error) {
      this.logger.warn(
        `메시지를 밀어 주지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 방이 바뀌었다고(conversation.updated) 참가자의 화면에 알린다. userIds를 주면 그 사람들에게만 보낸다(읽음, 알림 끄기처럼
  // 나만 알면 되는 변경). 이미 커밋된 변경에만 부르고, 전달이 실패해도 던지지 않는다.
  async publishUpdated(
    conversationId: string,
    reason: ConversationUpdateReason,
    userIds?: string[],
  ): Promise<void> {
    try {
      const targets =
        userIds ??
        (await this.repository.findWithMembers(conversationId))?.members.map(
          (m) => m.userId,
        ) ??
        [];
      if (targets.length === 0) return;
      const payload: ConversationUpdatedPayload = { conversationId, reason };
      await this.realtime.toUsers(targets, 'conversation.updated', payload);
    } catch (error) {
      this.logger.warn(
        `방의 변경을 밀어 주지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 새 메시지를 참가자 한 사람씩의 눈으로 만든다(mine과 안내 줄 문구가 사람마다 다르다). 실시간 전달과 푸시가 쓴다.
  async deliveriesOf(event: MessageCreated): Promise<MessageDeliveries | null> {
    const room = await this.repository.findWithMembers(event.conversationId);
    if (!room) return null;
    // 이름은 푸시를 보낼 때만 필요해서, 처음 부를 때 한 번만 읽는다.
    let lookups: Promise<Lookups> | null = null;
    const loadLookups = (): Promise<Lookups> => {
      lookups ??= (async () => {
        const loaded = this.newLookups();
        await this.preload([room], loaded);
        return loaded;
      })();
      return lookups;
    };
    // 안내 줄만 이름을 품고 있다: 글·카드는 탈퇴 여부를 읽지 않는다.
    const deleted =
      event.message.kind === 'SYSTEM'
        ? await this.deletedPartiesOf([room])
        : undefined;
    return {
      conversationId: room.id,
      status: room.status,
      deliveries: room.members.map((member) => {
        const viewer = this.viewerOf(room, member.userId, deleted);
        return {
          userId: member.userId,
          role: this.roleOf(room, member.userId),
          isSender: event.message.senderId === member.userId,
          muted: member.mutedAt !== null,
          message: this.toMessage(event.message, viewer),
          preview: this.previewOfMessage(event.message, viewer),
          senderName: async () =>
            this.headerOf(room, member.userId, await loadLookups()).counterpart
              .name,
        };
      }),
    };
  }

  async list(userId: string): Promise<ConversationSummaryModel[]> {
    const rooms = await this.repository.listForMember(userId);
    if (rooms.length === 0) return [];
    const lookups = this.newLookups();
    await this.preload(rooms, lookups);
    const deleted = await this.deletedPartiesOf(rooms);
    const [lastMessages, unread] = await Promise.all([
      this.repository.lastMessages(rooms),
      this.repository.unreadCounts(
        userId,
        rooms.map((room) => ({
          id: room.id,
          lastSeq: room.lastSeq,
          lastReadSeq: this.memberOf(room, userId).lastReadSeq,
        })),
      ),
    ]);
    const lastById = new Map(lastMessages.map((m) => [m.conversationId, m]));
    const items = rooms.map((room) => {
      const header = this.headerOf(room, userId, lookups);
      const member = this.memberOf(room, userId);
      const last = lastById.get(room.id) ?? null;
      const summary: ConversationSummaryModel = {
        id: room.id,
        kind: this.partiesOf(room).kind,
        status: room.status,
        section: this.sectionOf(room, userId),
        counterpart: header.counterpart,
        contextLabel: header.contextLabel,
        lastMessage: last
          ? {
              kind: last.kind,
              preview: this.previewOfMessage(
                last,
                this.viewerOf(room, userId, deleted),
              ),
              at: last.createdAt.toISOString(),
            }
          : null,
        unreadCount: unread.get(room.id) ?? 0,
        muted: member.mutedAt !== null,
        stageLabel: this.stageLabelOf(room),
      };
      return { summary, room };
    });
    // 메시지 요청이 맨 위에 모이고, 그 안과 밖은 마지막 메시지가 최근인 방이 먼저다(메시지가 없으면 방을 만든 시각).
    const sortKey = (room: Conversation) =>
      (room.lastMessageAt ?? room.createdAt).getTime();
    return items
      .sort((a, b) => {
        const byRequest =
          Number(b.summary.section === 'REQUEST') -
          Number(a.summary.section === 'REQUEST');
        return byRequest !== 0 ? byRequest : sortKey(b.room) - sortKey(a.room);
      })
      .map((item) => item.summary);
  }

  async get(userId: string, id: string): Promise<ConversationDetailModel> {
    const room = await this.requireMember(userId, id);
    const lookups = this.newLookups();
    await this.preload([room], lookups);
    const header = this.headerOf(room, userId, lookups);
    const member = this.memberOf(room, userId);
    const subject = roomSubjectOf(room);
    // 제안 단계의 오퍼 방은 협업이 없다: 단계·계약·조건 칸은 비우고, 머리는 오퍼의 최신 판본과 차례로 채운다.
    const collaboration =
      subject.kind === 'COLLABORATION' ? subject.collaboration : null;
    const [unread, lastMessages, progress, blockedByMe] = await Promise.all([
      this.repository.unreadCounts(userId, [
        {
          id: room.id,
          lastSeq: room.lastSeq,
          lastReadSeq: member.lastReadSeq,
        },
      ]),
      this.repository.lastMessages([room]),
      this.collaborations.mapContractProgress(
        collaboration ? [collaboration.id] : [],
      ),
      this.repository.hasBlocked(userId, header.counterpart.userId),
    ]);
    const last = lastMessages[0] ?? null;
    // 목록·메시지 목록과 같이, 마지막 줄이 안내 줄이면 탈퇴한 사람의 이름을 가린다(글이면 조회를 더하지 않는다).
    const deleted =
      last?.kind === 'SYSTEM' ? await this.deletedPartiesOf([room]) : undefined;
    const viewer = this.viewerOf(room, userId, deleted);
    const isCreator = header.role === 'CREATOR';
    const open = room.status === 'OPEN';
    const card = isCreator ? await this.creators.getCardCopy(userId) : null;
    return {
      id: room.id,
      kind: this.partiesOf(room).kind,
      status: room.status,
      section: this.sectionOf(room, userId),
      counterpart: header.counterpart,
      contextLabel: header.contextLabel,
      lastMessage: last
        ? {
            kind: last.kind,
            preview: this.previewOfMessage(last, viewer),
            at: last.createdAt.toISOString(),
          }
        : null,
      unreadCount: unread.get(room.id) ?? 0,
      muted: member.mutedAt !== null,
      stageLabel: this.stageLabelOf(room),
      collaborationId: collaboration?.id ?? null,
      stage: collaboration?.stage ?? null,
      offerId: room.offerId,
      offerHead:
        subject.kind === 'OFFER'
          ? offerHeadOf(subject.offer, userId, this.clock.now())
          : null,
      myRole: header.role,
      requestedByMe: room.requestedById === userId,
      blockedByMe,
      lastSeq: room.lastSeq,
      lastReadSeq: member.lastReadSeq,
      // 가게 오퍼는 수락된 판본의 조건 사본이 방 머리의 보상이다. 수락 전(오퍼 방)에는 조건 사본이 없다.
      storeTerms:
        collaboration?.kind === 'STORE_OFFER'
          ? readTerms(collaboration.terms)
          : null,
      contractStatus: collaboration
        ? (progress.get(collaboration.id) ?? 'NONE')
        : 'NONE',
      canSend: open,
      canSendContentCard: open && isCreator && !!card?.headline,
    };
  }

  async listMessages(
    userId: string,
    id: string,
    query: ListMessagesQuery,
  ): Promise<MessageModel[]> {
    const room = await this.requireMember(userId, id);
    const rows = await this.repository.listMessages(room.id, {
      afterSeq: query.afterSeq,
      beforeSeq: query.beforeSeq,
      limit: query.limit ?? MESSAGES_PAGE_MAX,
    });
    // 안내 줄이 하나라도 있을 때만 탈퇴 여부를 읽는다(글만 있는 쪽은 조회를 더하지 않는다).
    const deleted = rows.some((row) => row.kind === 'SYSTEM')
      ? await this.deletedPartiesOf([room])
      : undefined;
    const viewer = this.viewerOf(room, userId, deleted);
    return rows.map((row) => this.toMessage(row, viewer));
  }

  // 같은 clientId로 다시 보내면 새 행 없이 첫 행을 돌려준다(보내기를 다시 누르거나 연결이 끊겼다 붙은 경우).
  async send(
    userId: string,
    id: string,
    input: SendMessageDto,
  ): Promise<MessageModel> {
    const room = await this.requireMember(userId, id);
    const viewer = this.viewerOf(room, userId);
    const first = await this.repository.findByClientId(
      room.id,
      userId,
      input.clientId,
    );
    if (first) return this.toMessage(first, viewer);

    let text: string | null = null;
    let cardTitle: string | null = null;
    let cardPhotoPath: string | null = null;
    if (input.kind === 'TEXT') {
      text = (input.text ?? '').trim();
      if (text === '') {
        throw new AppError('VALIDATION_FAILED', '메시지를 입력해 주세요.');
      }
      // 글자 수는 코드 포인트로 센다(DB 제약과 같다).
      if (Array.from(text).length > 1000) {
        throw new AppError('VALIDATION_FAILED', '1,000자까지 보낼 수 있어요.');
      }
    } else {
      // 생성된 클라이언트는 보내지 않은 칸을 null로 보낸다: null은 보내지 않은 것과 같다.
      if (input.text !== undefined && input.text !== null) {
        throw new AppError(
          'VALIDATION_FAILED',
          '콘텐츠 카드에는 글을 붙일 수 없어요.',
        );
      }
      if (viewer.role !== 'CREATOR') {
        throw new AppError(
          'FORBIDDEN',
          '크리에이터만 콘텐츠 카드를 보낼 수 있어요.',
        );
      }
      const card = await this.creators.getCardCopy(userId);
      if (!card?.headline) {
        throw new AppError('CONFLICT', '보낼 콘텐츠 카드가 아직 없어요.');
      }
      // 보낸 뒤에 프로필의 카드를 고쳐도 대화의 카드는 그대로여야 해서 사본으로 넣는다.
      cardTitle = card.headline;
      cardPhotoPath = card.photoPath;
    }
    if (room.status !== 'OPEN') {
      throw new AppError('CONFLICT', '지금은 메시지를 보낼 수 없어요.');
    }

    let row: Message | null;
    try {
      row = await this.repository.appendMessage({
        conversationId: room.id,
        senderId: userId,
        clientId: input.clientId,
        kind: input.kind,
        text,
        cardTitle,
        cardPhotoPath,
        systemCode: null,
        systemParams: null,
        requireOpen: true,
        now: this.clock.now(),
      });
    } catch (error) {
      // 같은 clientId가 동시에 두 번 들어와 한쪽이 유일 제약에 졌다: 이긴 쪽의 행을 돌려준다.
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.repository.findByClientId(
        room.id,
        userId,
        input.clientId,
      );
      if (!winner) throw error;
      return this.toMessage(winner, viewer);
    }
    if (!row) {
      throw new AppError('CONFLICT', '지금은 메시지를 보낼 수 없어요.');
    }
    await this.events.publish({
      conversationId: room.id,
      collaborationId: room.collaborationId,
      message: row,
      memberIds: room.members.map((m) => m.userId),
    });
    return this.toMessage(row, viewer);
  }

  async markRead(userId: string, id: string, seq: number): Promise<void> {
    const room = await this.requireMember(userId, id);
    if (seq > room.lastSeq) {
      throw new AppError(
        'VALIDATION_FAILED',
        '방의 마지막 번호보다 큰 번호까지는 읽을 수 없어요.',
      );
    }
    await this.repository.markRead(room.id, userId, seq, this.clock.now());
    // 읽은 번호는 내 다른 기기만 알면 된다.
    await this.publishUpdated(room.id, 'READ', [userId]);
  }

  async setMuted(
    userId: string,
    id: string,
    muted: boolean,
  ): Promise<{ muted: boolean }> {
    const room = await this.requireMember(userId, id);
    await this.repository.setMuted(room.id, userId, muted, this.clock.now());
    // 알림 끄기는 내 설정이라 내 다른 기기만 알면 된다.
    await this.publishUpdated(room.id, 'STATUS', [userId]);
    return { muted };
  }

  private async requireMember(userId: string, id: string): Promise<Room> {
    const room = UUID.test(id)
      ? await this.repository.findForMember(id, userId)
      : null;
    if (!room) throw notFound();
    return room;
  }

  private memberOf(room: Room, userId: string) {
    const member = room.members.find((m) => m.userId === userId);
    if (!member) throw notFound();
    return member;
  }

  // deleted를 주면 안내 줄에서 탈퇴한 사람의 이름을 가린다(안 주면 가리지 않는다: 내 글만 다루는 길).
  private viewerOf(
    room: Room,
    userId: string,
    deleted?: ReadonlySet<string>,
  ): SystemViewer {
    const parties = this.partiesOf(room);
    return {
      userId,
      role: parties.creatorId === userId ? 'CREATOR' : 'COMMISSIONER',
      deletedUserIds: deleted,
      partyIds: {
        COMMISSIONER: parties.commissionerId,
        CREATOR: parties.creatorId,
      },
    };
  }

  // 방의 두 사람 중 탈퇴한 사람. 안내 줄의 이름은 쓴 때의 사본이라 읽을 때마다 이 답으로 가린다.
  // 탈퇴 접수를 되돌리면(막는 사유가 뒤늦게 나온 경우) 저장된 글을 건드리지 않았으니 이름도 저절로 돌아온다.
  private async deletedPartiesOf(rooms: Room[]): Promise<Set<string>> {
    const ids = new Set<string>();
    for (const room of rooms) {
      const parties = this.partiesOf(room);
      ids.add(parties.commissionerId);
      ids.add(parties.creatorId);
    }
    return this.repository.findDeletedUserIds([...ids]);
  }

  // 목록에서 이름 옆에 붙는 꼬리. 협업 없이 오퍼만 가진 방(제안 단계)이 열려 있을 때만 "제안 중"이다. 제안이 끝나
  // 닫힌 오퍼 방은 더 이상 제안 중이 아니므로 꼬리를 비워, 앱이 가게 이름(contextLabel)을 대신 보이게 한다(새 문구 없음).
  private stageLabelOf(room: Room): string | null {
    return roomSubjectOf(room).kind === 'OFFER' && room.status !== 'CLOSED'
      ? PROPOSING_LABEL
      : null;
  }

  // 내가 답해야 하는 메시지 요청만 위에 모인다. 내가 보낸 요청은 일반 목록에서 "수락을 기다리고 있어요"로 보인다.
  private sectionOf(room: Room, userId: string): 'REQUEST' | 'NORMAL' {
    return room.status === 'REQUESTED' && room.requestedById !== userId
      ? 'REQUEST'
      : 'NORMAL';
  }

  private previewOfMessage(message: Message, viewer: SystemViewer): string {
    if (message.kind === 'TEXT') return previewOf(message.text ?? '');
    if (message.kind === 'CONTENT_CARD') return CARD_PREVIEW;
    return previewOf(this.systemText(message, viewer));
  }

  // 운영 명령 show-conversation(CLI·관리자 웹 W7)이 안내 줄을 앱과 같은 문구로 보이게 한다. 저장된 코드·값 원문
  // ([OPERATOR_NOTE] {"text":…})을 교수·PM이 읽지 않게, 문구 규칙은 이 모듈 한 곳에 둔다(Ruling A14).
  // 운영자는 방의 사람이 아니라서 방에 없는 사람의 눈으로 만든다: 보는 사람에 따라 갈리는 줄은 이름이 든 3인칭 쪽이 나온다.
  // 모르는 코드(옛 줄 등)면 null을 돌려 부르는 쪽이 저장된 코드와 값을 그대로 보이게 한다.
  systemTextForOperator(message: Message): string | null {
    if (!SYSTEM_CODES.includes(message.systemCode as SystemCode)) return null;
    return this.systemText(message, OPERATOR_VIEWER);
  }

  private systemText(message: Message, viewer: SystemViewer): string {
    const params =
      message.systemParams !== null &&
      typeof message.systemParams === 'object' &&
      !Array.isArray(message.systemParams)
        ? (message.systemParams as SystemParams)
        : {};
    return renderSystemLine(message.systemCode as SystemCode, params, viewer);
  }

  private toMessage(message: Message, viewer: SystemViewer): MessageModel {
    const mine =
      message.senderId !== null && message.senderId === viewer.userId;
    return {
      id: message.id,
      seq: message.seq,
      kind: message.kind,
      mine,
      clientId: mine ? message.clientId : null,
      text:
        message.kind === 'TEXT'
          ? message.text
          : message.kind === 'SYSTEM'
            ? this.systemText(message, viewer)
            : null,
      card:
        message.kind === 'CONTENT_CARD'
          ? {
              title: message.cardTitle ?? '',
              photoUrl: message.cardPhotoPath
                ? this.storage.publicUrl(message.cardPhotoPath)
                : null,
            }
          : null,
      createdAt: message.createdAt.toISOString(),
    };
  }

  private newLookups(): Lookups {
    return {
      creators: new Map(),
      stores: new Map(),
    };
  }

  // 방마다 읽지 않고 한 번에 읽어 둔다(상대·가게는 한 건씩 한 번만).
  // 오퍼 방은 협업 방과 같은 모양(partiesOf)으로 읽어 가게·크리에이터를 같은 길로 채운다.
  private async preload(rooms: Room[], lookups: Lookups): Promise<void> {
    const parties = rooms.map((room) => this.partiesOf(room));
    const creatorIds = [...new Set(parties.map((p) => p.creatorId))];
    await Promise.all([
      ...creatorIds.map(async (id) => {
        const summary = await this.creators.getSummary(id);
        lookups.creators.set(
          id,
          summary
            ? { name: summary.displayName, photoUrl: summary.photoUrl }
            : null,
        );
      }),
      ...[
        ...new Set(parties.flatMap((p) => (p.storeId ? [p.storeId] : []))),
      ].map(async (id) => {
        const store = await this.stores.getPartyCard(id);
        lookups.stores.set(
          id,
          store ? { name: store.name, photoUrl: store.coverPhotoUrl } : null,
        );
      }),
    ]);
  }

  // 상대 줄(이름·사진)과 맥락 줄. 프로필이 지워졌으면 역할 이름으로 대신한다.
  // 오퍼 방은 가게 오퍼 협업 방과 같다: 크리에이터에게는 가게, 사장님에게는 크리에이터가 상대다.
  private headerOf(room: Room, userId: string, lookups: Lookups): Header {
    const parties = this.partiesOf(room);
    const role = this.viewerOf(room, userId).role;
    const creator = lookups.creators.get(parties.creatorId) ?? null;
    const store = parties.storeId
      ? (lookups.stores.get(parties.storeId) ?? null)
      : null;
    return {
      role,
      contextLabel: store?.name ?? '가게',
      counterpart:
        role === 'CREATOR'
          ? {
              userId: parties.commissionerId,
              name: store?.name ?? '가게',
              photoUrl: store?.photoUrl ?? null,
            }
          : {
              userId: parties.creatorId,
              name: creator?.name ?? '크리에이터',
              photoUrl: creator?.photoUrl ?? null,
            },
    };
  }
}
