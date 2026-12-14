import { Injectable } from '@nestjs/common';
import {
  PlaceLinkSource,
  PlaceLinkStatus,
  PlaceMatchMethod,
  Prisma,
  StorePlaceLink,
} from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { PlaceSignals } from './place-score';

// 운영 명령은 감사 기록과 같은 트랜잭션에서 쓰려고 트랜잭션 클라이언트를 넘긴다. 없으면 일반 클라이언트다.
type Db = PrismaService | Prisma.TransactionClient;

export interface PlaceLinkRow {
  storeId: string;
  source: PlaceLinkSource;
  externalId: string;
  method: PlaceMatchMethod;
  status: PlaceLinkStatus;
  score: number | null;
  signals: PlaceSignals | null;
  evidenceUrl: string | null;
  confirmedBy: string | null;
  confirmedAt: Date | null;
}

const LINKED_INDEX = 'store_place_links_linked_external_key';
// 이름이 같은 다른 공개 가게는 프랜차이즈 판정에 "있는지"만 쓰므로 많이 읽을 필요가 없다.
const SAME_NAME_LIMIT = 50;

// 같은 외부 장소가 이미 다른 가게에 LINKED일 때 나는 부분 유니크 위반인가.
// 이 표의 다른 유일 제약은 (store_id, source, external_id)뿐이라, 대상이 인덱스 이름이거나
// store_id 없이 (source, external_id)만 가리키면 LINKED 위반이다.
function isLinkedElsewhere(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target: unknown = error.meta?.target;
  const names = (Array.isArray(target) ? target : [target]).filter(
    (name): name is string => typeof name === 'string',
  );
  if (names.some((name) => name.includes(LINKED_INDEX))) return true;
  return (
    names.includes('source') &&
    names.includes('external_id') &&
    !names.includes('store_id')
  );
}

@Injectable()
export class PlaceLinksRepository {
  constructor(private readonly prisma: PrismaService) {}

  private db(tx?: Prisma.TransactionClient): Db {
    return tx ?? this.prisma;
  }

  findByKey(
    storeId: string,
    source: PlaceLinkSource,
    externalId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<StorePlaceLink | null> {
    return this.db(tx).storePlaceLink.findUnique({
      where: {
        storeId_source_externalId: { storeId, source, externalId },
      },
    });
  }

  // 같은 외부 장소가 이 가게가 아닌 다른 가게에 LINKED인가.
  async findLinkedElsewhere(
    source: PlaceLinkSource,
    externalId: string,
    storeId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const row = await this.db(tx).storePlaceLink.findFirst({
      where: {
        source,
        externalId,
        status: 'LINKED',
        storeId: { not: storeId },
      },
      select: { id: true },
    });
    return row !== null;
  }

  // (store_id, source, external_id)의 한 줄을 만들거나 고친다. LINKED로 쓰다가 다른 가게가 먼저 LINKED라면
  // 부분 유니크가 막아 줄은 바뀌지 않고 'LINKED_ELSEWHERE'를 돌려준다. 다른 위반은 그대로 던진다.
  async upsert(
    row: PlaceLinkRow,
    tx?: Prisma.TransactionClient,
  ): Promise<StorePlaceLink | 'LINKED_ELSEWHERE'> {
    const { storeId, source, externalId, signals, ...fields } = row;
    const data = {
      ...fields,
      signals:
        signals === null ? Prisma.DbNull : (signals as Prisma.InputJsonObject),
    };
    try {
      return await this.db(tx).storePlaceLink.upsert({
        where: {
          storeId_source_externalId: { storeId, source, externalId },
        },
        create: { storeId, source, externalId, ...data },
        update: data,
      });
    } catch (error) {
      if (isLinkedElsewhere(error)) return 'LINKED_ELSEWHERE';
      throw error;
    }
  }

  findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<StorePlaceLink | null> {
    return this.db(tx).storePlaceLink.findUnique({ where: { id } });
  }

  // 지워진(deleted_at) 가게는 없는 것으로 본다. 운영자가 id를 잘못 넣어도 외래 키 오류가 아니라 문구로 거절하려는 것이다.
  async storeExists(
    storeId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const row = await this.db(tx).store.findFirst({
      where: { id: storeId, deletedAt: null },
      select: { id: true },
    });
    return row !== null;
  }

  // 연결됨·대기인 줄만 REVOKED로 바꾼다. 조건을 UPDATE에 넣어 읽은 뒤 바뀐 줄을 덮지 않는다. 바뀐 줄이 있으면 true다.
  async revokeActive(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const result = await this.db(tx).storePlaceLink.updateMany({
      where: { id, status: { in: ['LINKED', 'PENDING'] } },
      data: { status: 'REVOKED' },
    });
    return result.count > 0;
  }

  // 다른 광고주의 줄은 없는 것처럼 null이다.
  findOwned(id: string, storeId: string): Promise<StorePlaceLink | null> {
    return this.prisma.storePlaceLink.findFirst({ where: { id, storeId } });
  }

  // 내 가게. 지워진(deleted_at) 가게는 없는 것으로 본다(StoresRepository.findActiveByOwnerId와 같은 조건).
  // 가게 모듈을 import하면 가게 서비스가 이 모듈을 부를 때 모듈이 서로를 가리키므로, 이 표의 저장소가 직접 읽는다.
  findMyStore(
    ownerId: string,
  ): Promise<{ id: string; name: string | null } | null> {
    return this.prisma.store.findFirst({
      where: { ownerId, deletedAt: null },
      select: { id: true, name: true },
    });
  }

  // 확인 카드를 만들 때 쓴다. 가게 이름은 줄에 없어서 함께 읽는다. 다른 광고주의 줄은 null이다.
  async findOwnedWithStoreName(
    id: string,
    storeId: string,
  ): Promise<{ link: StorePlaceLink; storeName: string | null } | null> {
    const row = await this.prisma.storePlaceLink.findFirst({
      where: { id, storeId },
      include: { store: { select: { name: true } } },
    });
    if (!row) return null;
    const { store, ...link } = row;
    return { link, storeName: store.name };
  }

  listPending(storeId: string, limit: number): Promise<StorePlaceLink[]> {
    return this.prisma.storePlaceLink.findMany({
      where: { storeId, status: 'PENDING' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
  }

  // 이 가게에 연결된(LINKED) 네이버 플레이스 ID. 사장님이 직접 넣은 지도 링크(OWNER_LINK)를 먼저 믿고, 없으면 가장 최근 연결이다.
  // 가게 하나에 연결 줄이 둘 이상일 수 있어(점수 자동 연결 + 확인 카드) 순서를 정해 하나만 돌려준다.
  async linkedNaverPlaceId(storeId: string): Promise<string | null> {
    const rows = await this.prisma.storePlaceLink.findMany({
      where: { storeId, source: 'NAVER_PLACE', status: 'LINKED' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { externalId: true, method: true },
      take: 10,
    });
    const owner = rows.find((r) => r.method === 'OWNER_LINK');
    return (owner ?? rows[0])?.externalId ?? null;
  }

  // 사장님이 A2 지도 링크를 바꾸거나 지울 때 옛 줄만 해제한다. 점수·확인 카드로 붙은 줄은 건드리지 않는다.
  async revokeOwnerMapLinks(storeId: string): Promise<void> {
    await this.prisma.storePlaceLink.updateMany({
      where: {
        storeId,
        source: 'NAVER_PLACE',
        method: 'OWNER_LINK',
        status: 'LINKED',
      },
      data: { status: 'REVOKED' },
    });
  }

  // 탈퇴한 가게(P13)의 연결과 대기를 해제한다. 거절은 거절로 남긴다.
  async revokeAllForStore(storeId: string): Promise<void> {
    await this.prisma.storePlaceLink.updateMany({
      where: { storeId, status: { in: ['LINKED', 'PENDING'] } },
      data: { status: 'REVOKED' },
    });
  }

  // 이름이 namePrefix로 시작하는(대소문자 무시) 다른 공개 가게의 이름. 핵심 이름 비교는 서비스가 한다.
  // Prisma의 startsWith는 %와 _를 그대로 와일드카드로 넘기므로, 이름 속 문자로 읽히게 직접 막아 ILIKE로 묻는다.
  async existsOtherPublishedSameName(
    storeId: string,
    namePrefix: string,
  ): Promise<string[]> {
    const pattern = `${namePrefix.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const rows = await this.prisma.$queryRaw<{ name: string }[]>`
      SELECT name FROM stores
      WHERE id <> ${storeId}::uuid
        AND status = 'PUBLISHED'
        AND deleted_at IS NULL
        AND name ILIKE ${pattern} ESCAPE '\\'
      LIMIT ${SAME_NAME_LIMIT}`;
    return rows.map((r) => r.name);
  }
}
