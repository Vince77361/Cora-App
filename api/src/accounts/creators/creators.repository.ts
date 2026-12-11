import { Injectable } from '@nestjs/common';
import { ContentFormat, CreatorProfile, CreatorSeries } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

// 저장할 값. 선택 항목은 비어 있으면 null이다.
export interface CreatorProfileData {
  displayName: string;
  contentFocus: string | null;
  instagramHandle: string | null;
  photoPath: string | null;
  regionSido: string | null;
  regionSigungu: string | null;
  nationwide: boolean;
  bio: string | null;
  naverBlogId: string | null;
  // 블로그 아이디가 바뀌거나 지워질 때만 null로 보낸다(본인 확인을 다시 받게). 빠지면 그대로 둔다.
  naverBlogVerifyCode?: null;
  naverBlogVerifiedAt?: null;
}

// 보낸 칸만 고친다(키가 없으면 그대로, null이면 지운다). 프로필 전체 저장(upsert)이 건드리지 않는 꼬리표·작업 재개일도 여기서만 쓴다.
export interface CreatorProfilePatch {
  displayName?: string;
  bio?: string | null;
  customTags?: string[];
  availableFrom?: Date | null;
  photoPath?: string;
}

export interface CreatorSeriesData {
  name: string;
  format: ContentFormat;
  note: string | null;
}

// 프로필과 인스타그램 연결(연결이 없거나 지워졌으면 null). 연결 여부와 팔로워 수는 여기서 한 번에 읽는다.
// CreatorsModule이 InstagramModule을 import하면 순환이라, 연결 테이블은 관계로 읽는다.
export type CreatorProfileRow = CreatorProfile & {
  instagram: { handle: string; followers: number | null } | null;
};

// 카드로 보여 줄 때 필요한 프로필 열과 가입 시각(최근 가입 순 정렬).
export type CreatorCardRow = CreatorProfile & { joinedAt: Date };

const PROFILE_INCLUDE = {
  user: {
    select: {
      instagramConnection: {
        select: { handle: true, followers: true, deletedAt: true },
      },
    },
  },
} as const;

// 관계로 읽은 연결을 프로필 행의 instagram 칸으로. 연결이 없거나 지워졌으면 null이다.
function withInstagram(
  row: CreatorProfile & {
    user: {
      instagramConnection: {
        handle: string;
        followers: number | null;
        deletedAt: Date | null;
      } | null;
    };
  },
): CreatorProfileRow {
  const { user, ...profile } = row;
  const connection = user.instagramConnection;
  return {
    ...profile,
    instagram:
      connection && !connection.deletedAt
        ? { handle: connection.handle, followers: connection.followers }
        : null,
  };
}

// 크리에이터 조회는 모두 여기를 거친다. 4번 계획이 목록 조건(피하는 업종 등)을 이곳에 끼운다.
@Injectable()
export class CreatorsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 지워진(deleted_at) 행은 없는 것으로 본다.
  async findActiveByUserId(userId: string): Promise<CreatorProfileRow | null> {
    const row = await this.prisma.creatorProfile.findFirst({
      where: { userId, deletedAt: null },
      include: PROFILE_INCLUDE,
    });
    return row ? withInstagram(row) : null;
  }

  // 지금 새 오퍼·입찰·하트를 받을 수 있는 크리에이터의 프로필. findActiveByUserId에 "계정이 탈퇴하지 않았다"를 더한 것이다.
  // 탈퇴는 users.deleted_at을 접수 때 먼저 채우고(정리 작업은 그 뒤) 프로필 행은 이름만 바꿔 남기므로, 프로필의 deletedAt만 보면
  // 탈퇴가 끝난 사람과 정리 중인 사람이 모두 살아 있는 것으로 읽힌다. 상대 화면 읽기(보낸 오퍼 목록 등)는 탈퇴한 사람도
  // "탈퇴한 사용자"로 보여 줘야 해서 findActiveByUserId는 그대로 두고, 새 행을 만드는 쪽만 이 함수를 쓴다.
  async findReachableByUserId(
    userId: string,
  ): Promise<CreatorProfileRow | null> {
    const row = await this.prisma.creatorProfile.findFirst({
      // 이용이 정지된 크리에이터도 새 오퍼·입찰·하트를 받을 수 없다(받아도 답할 수 없다). 이미 있는 행은 getSummary 쪽이라 그대로 읽힌다.
      where: {
        userId,
        deletedAt: null,
        user: { deletedAt: null, suspendedAt: null },
      },
      include: PROFILE_INCLUDE,
    });
    return row ? withInstagram(row) : null;
  }

  // 여러 크리에이터의 프로필을 한 번에(목록이 줄마다 읽지 않게). 프로필이 없거나 지워진 사람은 결과에 없다.
  async findActiveByUserIds(userIds: string[]): Promise<CreatorProfileRow[]> {
    if (userIds.length === 0) return [];
    const rows = await this.prisma.creatorProfile.findMany({
      where: { userId: { in: userIds }, deletedAt: null },
      include: PROFILE_INCLUDE,
    });
    return rows.map(withInstagram);
  }

  // 카드를 만들 활동 중인 크리에이터. 탈퇴(지워진 계정)와 지워진 프로필은 없는 것이다. 최근 가입 순.
  // ids를 주면 그 가운데서만 읽는다(저장된 오늘 목록을 다시 펼칠 때).
  async listForCards(ids?: string[]): Promise<CreatorCardRow[]> {
    if (ids?.length === 0) return [];
    const rows = await this.prisma.creatorProfile.findMany({
      where: {
        deletedAt: null,
        ...(ids ? { userId: { in: ids } } : {}),
        // 이용이 정지된 사람은 카드(추천·둘러보기)에 나오지 않는다(브랜드 탐색 설계 "둘러보기").
        user: { role: 'CREATOR', deletedAt: null, suspendedAt: null },
      },
      include: { user: { select: { createdAt: true } } },
      orderBy: [{ user: { createdAt: 'desc' } }, { userId: 'asc' }],
    });
    return rows.map(({ user, ...profile }) => ({
      ...profile,
      joinedAt: user.createdAt,
    }));
  }

  // 프로필이 없어도 연결은 있을 수 있다(연결을 먼저 한 크리에이터). 프로필을 저장할 때 연결된 아이디를 따르려고 따로 읽는다.
  async findConnectedHandle(userId: string): Promise<string | null> {
    const connection = await this.prisma.instagramConnection.findFirst({
      where: { creatorId: userId, deletedAt: null },
      select: { handle: true },
    });
    return connection?.handle ?? null;
  }

  // 연결한 계정의 아이디로 프로필의 인스타그램 아이디를 덮어쓴다. 프로필이 아직 없으면 할 일이 없다.
  async updateInstagramHandle(userId: string, handle: string): Promise<void> {
    await this.prisma.creatorProfile.updateMany({
      where: { userId, deletedAt: null },
      data: { instagramHandle: handle },
    });
  }

  // 동시에 두 번 불려도 행이 하나만 생기도록 user_id 유니크로 upsert한다.
  // 지워진 행이 있으면 되살려서 같은 user_id 유니크와 부딪히지 않게 한다.
  // 돌려주는 값에는 연결 정보도 담아, 연결한 크리에이터가 프로필을 고쳐도 연결 표시가 그대로이게 한다.
  async upsert(
    userId: string,
    data: CreatorProfileData,
  ): Promise<CreatorProfileRow> {
    const saved = await this.prisma.creatorProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: { ...data, deletedAt: null },
    });
    return (
      (await this.findActiveByUserId(userId)) ?? { ...saved, instagram: null }
    );
  }

  // 지워지지 않은 프로필의 보낸 칸만 고친다. 그 사이 지워졌으면 null.
  async patch(
    userId: string,
    data: CreatorProfilePatch,
  ): Promise<CreatorProfileRow | null> {
    const { count } = await this.prisma.creatorProfile.updateMany({
      where: { userId, deletedAt: null },
      data,
    });
    return count === 0 ? null : this.findActiveByUserId(userId);
  }

  // 만든 순서.
  listSeries(creatorId: string): Promise<CreatorSeries[]> {
    return this.prisma.creatorSeries.findMany({
      where: { creatorId, deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  // 남의 시리즈는 없는 시리즈와 같게 보이도록 소유 조건을 id와 함께 건다.
  findSeries(creatorId: string, id: string): Promise<CreatorSeries | null> {
    return this.prisma.creatorSeries.findFirst({
      where: { id, creatorId, deletedAt: null },
    });
  }

  // 개수를 세고 넣는 사이에 다른 요청이 끼어 한도를 넘지 않게, 크리에이터 행을 잠그고 센다.
  // KEY SHARE를 막지 않는 잠금이라 이 사용자를 참조하는 다른 행의 insert(오퍼, 지원 등)는 기다리지 않는다. 한도에 닿았으면 null.
  createSeries(
    creatorId: string,
    data: CreatorSeriesData,
    max: number,
  ): Promise<CreatorSeries | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM users WHERE id = ${creatorId}::uuid FOR NO KEY UPDATE`;
      const count = await tx.creatorSeries.count({
        where: { creatorId, deletedAt: null },
      });
      if (count >= max) return null;
      return tx.creatorSeries.create({ data: { creatorId, ...data } });
    });
  }

  // 회원 탈퇴: 프로필의 이름을 label로 바꾸고 사진·소개·채널 정보를 지운다. 행은 남긴다(상대 화면이 이름 자리에 label을 보인다).
  // 지역은 개인 정보가 아니고 지역 제약(creator_profiles_region_check)이 둘 중 하나를 요구해서 그대로 둔다. 연재(시리즈)는 소프트 삭제한다.
  // 프로필이 없어도 연재만 정리한다. 몇 번 불러도 같은 값이 된다.
  async anonymizeForDeletion(
    userId: string,
    label: string,
    now: Date,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.creatorProfile.updateMany({
        where: { userId, deletedAt: null },
        data: {
          displayName: label,
          contentFocus: null,
          instagramHandle: null,
          photoPath: null,
          bio: null,
          naverBlogId: null,
          naverBlogVerifyCode: null,
          naverBlogVerifiedAt: null,
          cardHeadline: null,
          cardPhotoPath: null,
          customTags: [],
          availableFrom: null,
          updatedAt: now,
        },
      }),
      this.prisma.creatorSeries.updateMany({
        where: { creatorId: userId, deletedAt: null },
        data: { deletedAt: now },
      }),
    ]);
  }

  // 회원 탈퇴가 지울 프로필 사진 경로(사진 버킷). 프로필이 없으면 빈 목록.
  async listPhotoPaths(userId: string): Promise<string[]> {
    const row = await this.prisma.creatorProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { photoPath: true, cardPhotoPath: true },
    });
    return [row?.photoPath, row?.cardPhotoPath].filter(
      (path): path is string => !!path,
    );
  }
}
