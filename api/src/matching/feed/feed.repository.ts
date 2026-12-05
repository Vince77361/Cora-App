import { Injectable } from '@nestjs/common';
import { FeaturedPost } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

// 릴스에 쓰는 열: 어느 크리에이터의 어떤 파일인지만 있으면 된다.
export type ReelPostRow = Pick<
  FeaturedPost,
  | 'id'
  | 'creatorId'
  | 'kind'
  | 'mediaPath'
  | 'thumbnailPath'
  | 'videoPath'
  | 'durationSec'
  | 'caption'
  | 'createdAt'
>;

const REEL_SELECT = {
  id: true,
  creatorId: true,
  kind: true,
  mediaPath: true,
  thumbnailPath: true,
  videoPath: true,
  durationSec: true,
  caption: true,
  createdAt: true,
} as const;

// 남에게 보이는 대표 게시물의 한도 안(1~3번) 조건. 대표 게시물 모듈의 listLiveForCreators와 같다.
// 한도 숫자(3)는 creators 모듈의 규칙 파일이 원본이라 서비스가 넘겨 준다.
// 올린 사람이 지금도 탈퇴하지 않은 크리에이터여야 한다: 역할을 STORE로 바꾼 사람의 게시물에는 `제안하기`를 보낼 곳이 없다
// (카드·입찰 후보와 같은 기준).
function visiblePost(maxPosition: number) {
  return {
    deletedAt: null,
    hiddenAt: null,
    position: { lte: maxPosition },
    creator: { is: { role: 'CREATOR', deletedAt: null } },
  } as const;
}

@Injectable()
export class FeedRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 지우지도 숨기지도 않은 한도 안 대표 게시물 전부. 올린 사람이 보이는지는 서비스가 가시성 창구로 거른다.
  // anchor보다 늦게 올라온 것은 뺀다: 같은 커서로 이어 읽는 동안 새 게시물이 끼어 순서가 밀리지 않게 하려는 것이다.
  candidatePosts(maxPosition: number, anchor: Date): Promise<ReelPostRow[]> {
    return this.prisma.featuredPost.findMany({
      where: { ...visiblePost(maxPosition), createdAt: { lte: anchor } },
      select: REEL_SELECT,
    });
  }

  // 보기 기록을 남길 한 게시물. 안 보이는 게시물이면 null.
  findVisiblePost(
    postId: string,
    maxPosition: number,
  ): Promise<ReelPostRow | null> {
    return this.prisma.featuredPost.findFirst({
      where: { id: postId, ...visiblePost(maxPosition) },
      select: REEL_SELECT,
    });
  }

  // 지금 순환 번호. 행이 없으면 0으로 만든다(두 요청이 동시에 만들어도 한 행만 남는다).
  async currentCycle(viewerId: string): Promise<number> {
    await this.prisma.feedState.createMany({
      data: [{ viewerId }],
      skipDuplicates: true,
    });
    const state = await this.prisma.feedState.findUniqueOrThrow({
      where: { viewerId },
      select: { cycle: true },
    });
    return state.cycle;
  }

  // 순환 번호를 from에서 from + 1로 올린다. 조건부 갱신이라 두 요청이 같은 from으로 동시에 와도 한 번만 오른다.
  // 이미 다른 요청이 올렸으면 그 값을 그대로 돌려준다.
  async bumpCycle(viewerId: string, from: number): Promise<number> {
    await this.prisma.feedState.updateMany({
      where: { viewerId, cycle: from },
      data: { cycle: from + 1 },
    });
    return this.currentCycle(viewerId);
  }

  // 그 순환에서 anchor까지 본 게시물 ID. anchor 뒤에 쌓인 기록은 빼서 이어 읽는 동안 순서가 흔들리지 않는다.
  async viewedPostIds(
    viewerId: string,
    cycle: number,
    anchor: Date,
  ): Promise<Set<string>> {
    const rows = await this.prisma.feedView.findMany({
      where: { viewerId, cycle, viewedAt: { lte: anchor } },
      select: { postId: true },
    });
    return new Set(rows.map((row) => row.postId));
  }

  // 이미 있으면 무시한다(같은 순환에서 같은 게시물은 한 번만 센다).
  async recordView(
    viewerId: string,
    postId: string,
    cycle: number,
    at: Date,
  ): Promise<void> {
    await this.prisma.feedView.createMany({
      data: [{ viewerId, postId, cycle, viewedAt: at }],
      skipDuplicates: true,
    });
  }
}
