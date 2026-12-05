import { Injectable } from '@nestjs/common';
import {
  OfferEndReason,
  OfferKind,
  OfferParty,
  OfferStatus,
  OfferVersion,
  Prisma,
} from '@prisma/client';
import { blockPairLockKey } from '../../core/common/block-pair';
import { PrismaService } from '../../core/prisma/prisma.service';
import { OfferTermsModel } from '../../accounts/stores/dto/offer-terms.model';
import { DECLINE_UNDO_SECONDS } from './offer-rules';
import { OfferVersionsRepository } from './offer-versions.repository';
import { SeriesCopy, turnAfter } from './proposal-rules';

// 연결된 지원의 상태를 함께 읽어, 이미 닫힌 지원에 닫기를 다시 부르지 않게 한다.
// 조건은 판본에 있어서 가장 새 판본 하나를 함께 읽는다(오퍼를 만드는 트랜잭션이 번호와 판본을 같이 올린다).
// 제안 단계 방(있으면)의 상태도 함께 읽는다: 끝난 제안의 방이 아직 열려 있을 때만 닫는 일을 하려고(목록마다 방을 다시 읽지 않게).
const WITH_APPLICATION = {
  application: { select: { status: true } },
  versions: { orderBy: { number: 'desc' }, take: 1 },
  conversation: { select: { id: true, status: true, collaborationId: true } },
} satisfies Prisma.OfferInclude;

export type OfferRow = Prisma.OfferGetPayload<{
  include: typeof WITH_APPLICATION;
}>;

// 오퍼의 가장 새 판본. 판본 없는 오퍼는 마이그레이션이 지켜 주는 불변식을 깬 것이라 던진다.
export function latestVersionOf(row: OfferRow): OfferVersion {
  const latest = row.versions[0];
  if (!latest) throw new Error('오퍼에 판본이 없어요.');
  return latest;
}

// 오퍼와 판본 1을 한 번에 만든다. 처음 보내는 쪽은 사장님이다.
export interface NewOffer {
  storeId: string;
  // 가게 주인. 두 사람 쌍의 잠금(차단과 줄 세우기)에만 쓴다.
  ownerId: string;
  creatorId: string;
  applicationId: string | null;
  terms: OfferTermsModel;
  deliveryDueDate?: string | null;
  createdAt: Date;
  expiresAt: Date;
  // 빠른 입찰이면 BID와 입찰 금액. 비우면 보통 오퍼(STANDARD, 금액 없음)다. 둘은 DB CHECK가 함께 지킨다.
  kind?: OfferKind;
  bidAmount?: number | null;
}

// 크리에이터가 시작한 오퍼. 판본 1은 가게의 모집 조건, 판본 2는 크리에이터의 제안이다.
export interface NewCreatorOffer {
  storeId: string;
  // 가게 주인. 두 사람 쌍의 잠금(차단과 줄 세우기)에만 쓴다.
  ownerId: string;
  creatorId: string;
  // 판본 1: 가게가 공개한 모집 조건.
  storeTerms: OfferTermsModel;
  // 판본 2: 크리에이터의 제안. 판본 1(모집 조건)에는 날짜가 없다.
  terms: OfferTermsModel;
  deliveryDueDate?: string | null;
  idea: string | null;
  principles: string[];
  series: SeriesCopy | null;
  createdAt: Date;
  expiresAt: Date;
}

// 새 판본 하나. readVersion은 서비스가 읽은 최신 번호다(갱신 조건에 걸어 읽은 뒤 바뀌었으면 0행이 되게 한다).
export interface NewProposal {
  offerId: string;
  author: OfferParty;
  readVersion: number;
  terms: OfferTermsModel;
  deliveryDueDate?: string | null;
  idea: string | null;
  principles: string[];
  series?: SeriesCopy | null;
  now: Date;
  // 새 판본이 나올 때마다 응답 기한을 다시 센다.
  expiresAt: Date;
}

// 오퍼 갱신과 같은 트랜잭션에서 할 일(연결된 협업 만들기·옮기기, 방 열기·닫기). false를 돌려주면 오퍼 갱신까지 되돌린다.
// 차단이 끝낼 두 사람 사이의 열린 오퍼. 누가 차단했는지에 따라 끝낸 쪽과 상태를 정하는 데 쓰는 열만 읽는다.
export interface OpenOfferBetween {
  id: string;
  status: OfferStatus;
  applicationId: string | null;
  creatorId: string;
  storeId: string;
  turn: OfferParty;
  expiresAt: Date;
  declinedAt: Date | null;
  store: { ownerId: string };
}

export type InSameTransaction = (
  tx: Prisma.TransactionClient,
) => Promise<boolean | void>;

// 새 오퍼를 만드는 트랜잭션에서 할 일(방 열기). 만든 오퍼의 id를 받는다. 던지면 오퍼 만들기까지 되돌아간다.
export type WithNewOffer = (
  tx: Prisma.TransactionClient,
  offerId: string,
) => Promise<void>;

class Rollback extends Error {}

// 오퍼 조회와 상태 변경은 모두 여기를 거친다. 상태 변경은 모두 조건부 갱신(UPDATE ... WHERE status = 기대 상태)이라
// 동시에 와도 한 번만 바뀌고, 바뀐 행이 0이면 false를 돌려 서비스가 409로 바꾸게 한다.
@Injectable()
export class OffersRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly versions: OfferVersionsRepository,
  ) {}

  findById(id: string): Promise<OfferRow | null> {
    return this.prisma.offer.findFirst({
      where: { id, deletedAt: null },
      include: WITH_APPLICATION,
    });
  }

  // 소유 조건을 id와 함께 걸어, 남의 오퍼는 없는 오퍼와 같게 보이게 한다.
  findForStore(id: string, storeId: string): Promise<OfferRow | null> {
    return this.prisma.offer.findFirst({
      where: { id, storeId, deletedAt: null },
      include: WITH_APPLICATION,
    });
  }

  findForCreator(id: string, creatorId: string): Promise<OfferRow | null> {
    return this.prisma.offer.findFirst({
      where: { id, creatorId, deletedAt: null },
      include: WITH_APPLICATION,
    });
  }

  // 최근 순.
  listForStore(storeId: string): Promise<OfferRow[]> {
    return this.prisma.offer.findMany({
      where: { storeId, deletedAt: null },
      include: WITH_APPLICATION,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
  }

  // 도착 순. 받은 오퍼 화면은 보여 줄 수 있는 상태만 읽는다(만료·취소는 저장 뒤 목록에서 빠진다).
  listForCreator(creatorId: string): Promise<OfferRow[]> {
    return this.prisma.offer.findMany({
      where: {
        creatorId,
        deletedAt: null,
        status: { in: ['SENT', 'ACCEPTED', 'DECLINED'] },
      },
      include: WITH_APPLICATION,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  // 제안함이 읽는 오퍼. 상태를 가리지 않는다(합의·종료·만료도 제안함의 종료 탭에 보인다). 소유 조건이 곧 당사자 조건이다.
  listForProposals(party: OfferParty, ownerKey: string): Promise<OfferRow[]> {
    return this.prisma.offer.findMany({
      where: {
        deletedAt: null,
        ...(party === 'STORE'
          ? { storeId: ownerKey }
          : { creatorId: ownerKey }),
      },
      include: WITH_APPLICATION,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
  }

  // 판본 하나. 제안 상세가 바로 앞 판본을 읽을 때 쓴다. 판본은 오퍼의 것이라 오퍼 저장소가 읽는다(판본 저장소는 만들기만 한다).
  findVersion(offerId: string, number: number): Promise<OfferVersion | null> {
    return this.prisma.offerVersion.findUnique({
      where: { offerId_number: { offerId, number } },
    });
  }

  // 같은 가게·크리에이터의 열린 오퍼. 방금 거절해 아직 되돌릴 수 있는 것도 사장님에게는 "답을 기다려요"라 함께 본다.
  // 협업이 끝나 닫힌(closedAt) 오퍼는 열린 것이 아니다. 부분 유니크 인덱스도 같은 기준이다.
  // client를 주면 그 트랜잭션의 연결로 읽는다(빠른 입찰이 예산 잠금을 쥔 채 연결을 하나 더 잡지 않게).
  findOpen(
    storeId: string,
    creatorId: string,
    now: Date,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<OfferRow[]> {
    const undoSince = new Date(now.getTime() - DECLINE_UNDO_SECONDS * 1000);
    return client.offer.findMany({
      where: {
        storeId,
        creatorId,
        deletedAt: null,
        OR: [
          { status: { in: ['SENT', 'ACCEPTED'] }, closedAt: null },
          { status: 'DECLINED', declinedAt: { gt: undoSince } },
        ],
      },
      include: WITH_APPLICATION,
    });
  }

  // 열린 오퍼는 부분 유니크 인덱스가 하나로 막는다. 읽은 뒤 동시에 만들어 위반(P2002)이 나면 null.
  // 오퍼와 판본 1은 한 트랜잭션이다: 판본 없는 오퍼가 남으면 읽는 곳이 모두 깨진다.
  async create(
    data: NewOffer,
    alongWith?: WithNewOffer,
  ): Promise<OfferRow | null> {
    try {
      return await this.prisma.$transaction((tx) =>
        this.createIn(data, tx, alongWith),
      );
    } catch (error) {
      if (isUniqueViolation(error)) return null;
      throw error;
    }
  }

  // create와 같은 일을 부르는 쪽의 트랜잭션 안에서 한다(빠른 입찰이 예산 잠금과 한 트랜잭션으로 만든다).
  // 유일 위반(P2002)을 잡지 않는다: 위반 뒤의 트랜잭션은 더 쓸 수 없으므로 부르는 쪽이 던져 전체를 되돌려야 한다.
  async createIn(
    data: NewOffer,
    tx: Prisma.TransactionClient,
    alongWith?: WithNewOffer,
  ): Promise<OfferRow> {
    // 차단과 줄을 세운다: 차단이 먼저면 방을 열 때 차단을 보고(부르는 쪽이 되돌림), 오퍼가 먼저면 차단이 이 오퍼를 본다.
    await this.lockPair(data.ownerId, data.creatorId, tx);
    const offer = await tx.offer.create({
      data: {
        storeId: data.storeId,
        creatorId: data.creatorId,
        applicationId: data.applicationId,
        status: 'SENT',
        latestVersion: 1,
        // 처음 보낸 쪽은 사장님이고 크리에이터가 답할 차례다.
        turn: 'CREATOR',
        initiatedBy: 'STORE',
        kind: data.kind ?? 'STANDARD',
        bidAmount: data.bidAmount ?? null,
        createdAt: data.createdAt,
        expiresAt: data.expiresAt,
      },
    });
    await this.versions.insert(tx, {
      offerId: offer.id,
      number: 1,
      authorParty: 'STORE',
      terms: data.terms,
      deliveryDueDate: data.deliveryDueDate,
      createdAt: data.createdAt,
    });
    await alongWith?.(tx, offer.id);
    return tx.offer.findUniqueOrThrow({
      where: { id: offer.id },
      include: WITH_APPLICATION,
    });
  }

  // 크리에이터가 먼저 시작한 오퍼: 가게의 모집 조건(판본 1)과 크리에이터의 제안(판본 2)을 한 트랜잭션으로 만든다.
  // 응답할 차례는 사장님이다. 지원 잇기(linkApplication)는 같은 트랜잭션 안이라, 오퍼를 못 만들면 지원 변경도 함께 되돌아간다.
  // 열린 오퍼 중복(P2002)이나 지원 잇기 경쟁에서 졌으면 null이다.
  async createFromCreator(
    data: NewCreatorOffer,
    linkApplication: (tx: Prisma.TransactionClient) => Promise<string | null>,
    alongWith?: WithNewOffer,
  ): Promise<OfferRow | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // 차단과 줄을 세운다(create와 같다). 지원 잇기보다 먼저 잡아 잠금 순서를 쌍 → 행으로 맞춘다.
        await this.lockPair(data.ownerId, data.creatorId, tx);
        const applicationId = await linkApplication(tx);
        if (applicationId === null) throw new Rollback();
        const offer = await tx.offer.create({
          data: {
            storeId: data.storeId,
            creatorId: data.creatorId,
            applicationId,
            status: 'SENT',
            latestVersion: 2,
            turn: 'STORE',
            initiatedBy: 'CREATOR',
            createdAt: data.createdAt,
            expiresAt: data.expiresAt,
          },
        });
        await this.versions.insert(tx, {
          offerId: offer.id,
          number: 1,
          authorParty: 'STORE',
          terms: data.storeTerms,
          createdAt: data.createdAt,
        });
        await this.versions.insert(tx, {
          offerId: offer.id,
          number: 2,
          authorParty: 'CREATOR',
          terms: data.terms,
          deliveryDueDate: data.deliveryDueDate,
          idea: data.idea,
          principles: data.principles,
          series: data.series,
          createdAt: data.createdAt,
        });
        await alongWith?.(tx, offer.id);
        return tx.offer.findUniqueOrThrow({
          where: { id: offer.id },
          include: WITH_APPLICATION,
        });
      });
    } catch (error) {
      if (error instanceof Rollback || isUniqueViolation(error)) return null;
      throw error;
    }
  }

  // 새 판본: 오퍼를 읽은 번호·차례·기한 전일 때만 갱신(번호 +1, 차례를 상대에게, 응답 기한을 다시 셈)하고 판본을 넣는다.
  // 수락과 같은 번호 조건을 쓰므로 동시에 오면 하나만 이긴다(수락이 이기면 0행, 새 판본이 이기면 수락이 0행).
  // 0행이면 null이다.
  propose(
    data: NewProposal,
    alongWith?: InSameTransaction,
  ): Promise<OfferVersion | null> {
    const number = data.readVersion + 1;
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.offer.updateMany({
        where: {
          id: data.offerId,
          status: 'SENT',
          latestVersion: data.readVersion,
          turn: data.author,
          expiresAt: { gt: data.now },
          deletedAt: null,
        },
        data: {
          latestVersion: number,
          turn: turnAfter(data.author),
          expiresAt: data.expiresAt,
        },
      });
      if (count !== 1) return null;
      const version = await this.versions.insert(tx, {
        offerId: data.offerId,
        number,
        authorParty: data.author,
        terms: data.terms,
        deliveryDueDate: data.deliveryDueDate,
        idea: data.idea,
        principles: data.principles,
        series: data.series,
        createdAt: data.now,
      });
      await alongWith?.(tx);
      return version;
    });
  }

  // 사유를 골라 제안을 끝낸다. 읽은 판본 번호가 그대로일 때만이라, 그사이 새 판본이 나왔으면 0행이다.
  // 거절 후 30초 되돌리기(declinedAt)는 쓰지 않는다: 종료는 되돌릴 수 없다.
  // 방 닫기(alongWith)는 같은 트랜잭션이다.
  end(
    id: string,
    endedBy: OfferParty,
    status: 'CANCELLED' | 'DECLINED',
    reason: OfferEndReason,
    version: number,
    now: Date,
    alongWith?: InSameTransaction,
  ): Promise<boolean> {
    return this.updateWith(
      (tx) =>
        tx.offer.updateMany({
          where: {
            id,
            status: 'SENT',
            latestVersion: version,
            expiresAt: { gt: now },
            deletedAt: null,
          },
          data: { status, endReason: reason, endedBy, respondedAt: now },
        }),
      alongWith,
    );
  }

  // 수락은 기한 전(expiresAt > now)일 때만. 기한과 갱신 사이에 시간이 지나도 늦게 수락되지 않는다.
  // 본 판본 번호(version)가 latest_version과 같을 때만이라, 읽은 뒤 새 판본이 나왔으면 0행이 된다.
  // paymentDueAt이 null이면 낼 돈이 없는 오퍼다. 협업 만들기는 같은 트랜잭션에서 한다.
  accept(
    id: string,
    creatorId: string,
    version: number,
    now: Date,
    paymentDueAt: Date | null,
    alongWith?: InSameTransaction,
  ): Promise<boolean> {
    return this.updateWith(
      (tx) =>
        tx.offer.updateMany({
          where: {
            id,
            creatorId,
            status: 'SENT',
            latestVersion: version,
            expiresAt: { gt: now },
            deletedAt: null,
          },
          data: {
            status: 'ACCEPTED',
            acceptedAt: now,
            respondedAt: now,
            paymentDueAt,
          },
        }),
      alongWith,
    );
  }

  async decline(
    id: string,
    creatorId: string,
    now: Date,
    reason: OfferEndReason,
  ): Promise<boolean> {
    const { count } = await this.prisma.offer.updateMany({
      where: {
        id,
        creatorId,
        status: 'SENT',
        // 받은 쪽(차례인 쪽)만 거절한다. 내가 쓴 판본의 제안은 종료로 끝낸다.
        turn: 'CREATOR',
        expiresAt: { gt: now },
        deletedAt: null,
      },
      data: {
        status: 'DECLINED',
        declinedAt: now,
        respondedAt: now,
        endReason: reason,
        endedBy: 'CREATOR',
      },
    });
    return count === 1;
  }

  // 받는 쪽이 최신 판본을 봤다고 적는다. 열린 오퍼(SENT, 기한 전)이고 차례인 쪽(viewer)이며 번호가 최신일 때만이다.
  // 읽은 뒤 새 판본이 나왔거나 끝났으면 0행이다. 이미 같은 판본을 봤으면 처음 본 시각을 지키려고 건드리지 않는다.
  async markSeen(
    id: string,
    viewer: OfferParty,
    version: number,
    now: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.offer.updateMany({
      where: {
        id,
        status: 'SENT',
        turn: viewer,
        latestVersion: version,
        expiresAt: { gt: now },
        deletedAt: null,
        // seen_version은 latest_version을 넘지 않으므로 "작거나 비어 있음"이 "아직 이 판본을 안 봄"이다.
        OR: [{ seenVersion: null }, { seenVersion: { lt: version } }],
      },
      data: { seenVersion: version, seenAt: now },
    });
    return count === 1;
  }

  // 되돌리기 시간(30초) 안의 거절만. 그사이 같은 쌍에 새 오퍼가 열렸으면 부분 유니크 위반이라 false.
  // 되돌리면 열린 제안이 되살아나므로 차단과 줄을 세우고(쌍 잠금), 두 사람 사이에 차단이 있으면 되살리지 않는다(false, 설계 R14).
  async undoDecline(
    id: string,
    creatorId: string,
    ownerId: string,
    now: Date,
  ): Promise<boolean> {
    const undoSince = new Date(now.getTime() - DECLINE_UNDO_SECONDS * 1000);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockPair(ownerId, creatorId, tx);
        const blocks = await tx.block.count({
          where: {
            deletedAt: null,
            OR: [
              { blockerId: ownerId, blockedId: creatorId },
              { blockerId: creatorId, blockedId: ownerId },
            ],
          },
        });
        if (blocks > 0) return false;
        const { count } = await tx.offer.updateMany({
          where: {
            id,
            creatorId,
            status: 'DECLINED',
            declinedAt: { gt: undoSince },
            deletedAt: null,
          },
          data: {
            status: 'SENT',
            declinedAt: null,
            respondedAt: null,
            endReason: null,
            endedBy: null,
          },
        });
        return count === 1;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  // 두 사람 쌍의 잠금(트랜잭션이 끝날 때까지). 차단과 그 쌍의 열린 제안을 만들거나 되살리는 일을 한 줄로 세운다.
  // 쌍 잠금 앞에는 `bid_budgets` 행 잠금만 올 수 있다(빠른 입찰). 쌍을 잡은 뒤 `bid_budgets`를 잠그지 않는다.
  // 반대 순서로 잡는 흐름이 하나라도 생기면 교착이 생기므로 순서를 이것 하나로 고정한다(차단도 정산·오퍼·협업보다 먼저 잡는다).
  // 회원 탈퇴가 쌍마다 같은 순서로 잠그려고 밖에서도 부른다.
  async lockPair(
    a: string,
    b: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(${blockPairLockKey(a, b)}, 0))`;
  }

  // 취소는 읽은 상태(SENT 또는 ACCEPTED)에서만, 그 상태의 기한 전일 때만.
  // SENT는 가게가 쓴 판본이 최신(차례가 크리에이터)일 때만이다: 읽은 뒤 크리에이터가 새 판본을 내 차례가 가게로 넘어왔으면 0행이다.
  // 낼 돈이 없는 ACCEPTED(paymentDueAt null)는 서비스가 먼저 거르므로 여기까지 오지 않는다.
  cancel(
    id: string,
    storeId: string,
    from: 'SENT' | 'ACCEPTED',
    now: Date,
    alongWith?: InSameTransaction,
  ): Promise<boolean> {
    const alive =
      from === 'SENT'
        ? { expiresAt: { gt: now }, turn: 'CREATOR' as const }
        : { paymentDueAt: { gt: now } };
    return this.updateWith(
      (tx) =>
        tx.offer.updateMany({
          where: { id, storeId, status: from, deletedAt: null, ...alive },
          data: { status: 'CANCELLED' },
        }),
      alongWith,
    );
  }

  // 기한이 지나 만료로 저장한다. 읽은 상태가 그대로일 때만.
  expire(
    id: string,
    from: OfferStatus,
    alongWith?: InSameTransaction,
  ): Promise<boolean> {
    return this.updateWith(
      (tx) =>
        tx.offer.updateMany({
          where: { id, status: from, deletedAt: null },
          data: { status: 'EXPIRED' },
        }),
      alongWith,
    );
  }

  // 결제가 승인돼 결제 기한을 지운다. 오퍼는 ACCEPTED 그대로다. 이 갱신이 오퍼 행을 잠그므로,
  // 취소·만료(오퍼 → 협업 순)와 같은 순서로 잠가 교착을 피하려면 결제 승인 트랜잭션은 이것을 먼저 부른다.
  // ACCEPTED가 아니면(이미 만료·취소) 0행이라 false다.
  async clearPaymentDue(
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.offer.updateMany({
      where: { id, status: 'ACCEPTED', deletedAt: null },
      data: { paymentDueAt: null },
    });
    return count === 1;
  }

  // 오퍼 행을 잠그고 아직 ACCEPTED인지 본다. 결제를 만드는 트랜잭션이 단계를 확인하고 쓰는 사이에
  // 취소·만료·승인이 끼어들지 못하게 하려고, 승인과 같은 순서(오퍼 → 결제)로 가장 먼저 잡는다.
  async lockAccepted(
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM offers
      WHERE id = ${id}::uuid AND status = 'ACCEPTED' AND deleted_at IS NULL
      FOR UPDATE`;
    return rows.length === 1;
  }

  // 오퍼 행을 잠근 트랜잭션에서 run을 부른다. 잠근 뒤 다시 읽은 오퍼를 넘긴다(없으면 null).
  // 오퍼 방을 오퍼 밖에서 만들거나 닫을 때(옛 오퍼의 "대화하기", 확정된 거절의 방 닫기) 수락·종료·만료와 같은
  // 오퍼 → 방 순서로 잠가, 같은 오퍼에 방이 둘 생기거나 수락과 엇갈리지 않게 한다.
  withOfferLocked<T>(
    id: string,
    run: (tx: Prisma.TransactionClient, offer: OfferRow | null) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM offers WHERE id = ${id}::uuid AND deleted_at IS NULL FOR UPDATE`;
      const offer = await tx.offer.findFirst({
        where: { id, deletedAt: null },
        include: WITH_APPLICATION,
      });
      return run(tx, offer);
    });
  }

  // 차단: 두 사람 사이의 열린 오퍼(답을 기다리는 SENT, 협업이 끝나지 않은 ACCEPTED)와 아직 되돌릴 수 있는 거절
  // (DECLINED, 30초 안). 거절은 되돌리면 SENT로 살아나므로 차단이 함께 다뤄야 한다.
  // SENT·ACCEPTED의 행 잠금은 부르는 쪽이 먼저 잡는다(협업 저장소의 lockAndListBetween이 오퍼를 협업보다 먼저 잠근다).
  // 되돌리기는 차단과 같은 쌍 잠금으로 줄을 서므로 거절 행은 여기서 잠그지 않아도 차단 중에 되살아나지 않는다.
  listOpenBetween(
    a: string,
    b: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<OpenOfferBetween[]> {
    const undoSince = new Date(now.getTime() - DECLINE_UNDO_SECONDS * 1000);
    return tx.offer.findMany({
      where: {
        OR: [
          { status: { in: ['SENT', 'ACCEPTED'] }, closedAt: null },
          { status: 'DECLINED', declinedAt: { gt: undoSince } },
        ],
        deletedAt: null,
        AND: [
          {
            OR: [
              { creatorId: a, store: { ownerId: b } },
              { creatorId: b, store: { ownerId: a } },
            ],
          },
        ],
      },
      select: {
        id: true,
        status: true,
        applicationId: true,
        creatorId: true,
        storeId: true,
        turn: true,
        expiresAt: true,
        declinedAt: true,
        store: { select: { ownerId: true } },
      },
      orderBy: { id: 'asc' },
    });
  }

  // 회원 탈퇴: 이 사용자가 한쪽인 열린 제안(listOpenBetween과 같은 범위)의 상대 사용자 id들. 상대마다 쌍을 잠그고 끝낸다.
  async listOpenCounterparts(userId: string, now: Date): Promise<string[]> {
    const undoSince = new Date(now.getTime() - DECLINE_UNDO_SECONDS * 1000);
    const rows = await this.prisma.offer.findMany({
      where: {
        OR: [
          { status: { in: ['SENT', 'ACCEPTED'] }, closedAt: null },
          { status: 'DECLINED', declinedAt: { gt: undoSince } },
        ],
        deletedAt: null,
        AND: [{ OR: [{ creatorId: userId }, { store: { ownerId: userId } }] }],
      },
      select: { creatorId: true, store: { select: { ownerId: true } } },
    });
    const others = new Set<string>();
    for (const row of rows) {
      others.add(row.creatorId === userId ? row.store.ownerId : row.creatorId);
    }
    others.delete(userId);
    return [...others].sort();
  }

  transaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(run);
  }

  // 차단이 열린 제안(SENT, 기한 전)을 끝낸다: 차단한 쪽이 사유 BLOCKED로 끝낸 것과 같다(설계 R14).
  // 거절의 30초 되돌리기(declinedAt)는 쓰지 않는다: 차단은 되돌릴 수 없다. 읽은 뒤 상태가 바뀌었으면 0행이다.
  // 회원 탈퇴가 끝내는 열린 제안은 사유를 NO_REASON으로 저장한다(차단이 아니다).
  async endByBlock(
    id: string,
    endedBy: OfferParty,
    status: 'CANCELLED' | 'DECLINED',
    now: Date,
    tx: Prisma.TransactionClient,
    endReason: 'BLOCKED' | 'NO_REASON' = 'BLOCKED',
  ): Promise<boolean> {
    const { count } = await tx.offer.updateMany({
      where: { id, status: 'SENT', expiresAt: { gt: now }, deletedAt: null },
      data: { status, endReason, endedBy, respondedAt: now },
    });
    return count === 1;
  }

  // 차단: 아직 되돌릴 수 있는 거절을 지금 확정한다(되돌리기 창을 닫는다). 거절 시각을 창이 끝나는 시각으로 당겨,
  // 되돌리기·사장님 화면(30초 동안 기다림으로 보임)·거절 알림 작업이 모두 "확정된 거절"로 보게 한다. 사유·끝낸 쪽·응답 시각은 거절 그대로다.
  // 읽은 거절 시각이 그대로일 때만이라 그사이 되돌렸다가 다시 거절했으면 0행이다.
  async confirmDecline(
    id: string,
    declinedAt: Date,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.offer.updateMany({
      where: { id, status: 'DECLINED', declinedAt, deletedAt: null },
      data: {
        declinedAt: new Date(now.getTime() - DECLINE_UNDO_SECONDS * 1000),
      },
    });
    return count === 1;
  }

  // 응답 기한이 이미 지났지만 아직 SENT로 저장된 오퍼를 만료로 저장한다(부르는 쪽의 트랜잭션 안에서).
  // 읽을 때 만료(settle)가 저장하는 것과 같은 값이다.
  async expireUnansweredIn(
    id: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.offer.updateMany({
      where: { id, status: 'SENT', expiresAt: { lte: now }, deletedAt: null },
      data: { status: 'EXPIRED' },
    });
    return count === 1;
  }

  // 읽은 상태가 그대로일 때만 CANCELLED로 바꾼다. 연결된 협업은 부르는 쪽이 같은 트랜잭션에서 옮긴다.
  async cancelOpen(
    id: string,
    from: 'SENT' | 'ACCEPTED',
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.offer.updateMany({
      where: { id, status: from, deletedAt: null },
      data: { status: 'CANCELLED' },
    });
    return count === 1;
  }

  // 끝난 오퍼에 붙은 지원(아직 오퍼 받음인 것)을 닫는다. 지원은 오퍼 표와 같은 모듈이 맡는다.
  async closeApplications(
    applicationIds: string[],
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    if (applicationIds.length === 0) return;
    await tx.application.updateMany({
      where: { id: { in: applicationIds }, status: 'OFFERED' },
      data: { status: 'CLOSED' },
    });
  }

  // 오퍼 갱신(조건부)과 alongWith를 한 트랜잭션으로 묶는다. 갱신이 0행이면 alongWith는 부르지 않는다.
  // alongWith가 없으면 문장 하나짜리 갱신이라 트랜잭션을 열지 않는다: 목록을 읽을 때 여러 오퍼를
  // 동시에 정리하므로, 불필요한 대화형 트랜잭션이 연결을 붙잡아 풀이 마르는 것을 막는다.
  private async updateWith(
    update: (client: Pick<Prisma.TransactionClient, 'offer'>) => Promise<{
      count: number;
    }>,
    alongWith?: InSameTransaction,
  ): Promise<boolean> {
    if (!alongWith) return (await update(this.prisma)).count === 1;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const { count } = await update(tx);
        if (count !== 1) return false;
        if ((await alongWith(tx)) === false) throw new Rollback();
        return true;
      });
    } catch (error) {
      if (error instanceof Rollback) return false;
      throw error;
    }
  }
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
