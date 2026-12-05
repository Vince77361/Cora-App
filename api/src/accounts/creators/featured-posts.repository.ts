import { Injectable } from '@nestjs/common';
import { FeaturedPost, Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { MAX_FEATURED_POSTS } from './featured-post-rules';
import type { FeaturedPostDraft } from './featured-post-rules';

export type FeaturedPostRow = FeaturedPost;

// 저장할 목록의 한 칸: 있던 게시물을 그대로 두거나(keepId) 새로 만든다(draft). 차례가 곧 순서(1번부터)다.
export type FeaturedPostPlanItem =
  { keepId: string } | { draft: FeaturedPostDraft };

// 인터랙티브 트랜잭션의 제한 시간. 기본 5초는 원격 DB에서 행을 하나씩 옮기는 저장에 빠듯해서 늘린다.
const REPLACE_TIMEOUT_MS = 15000;

// 같은 콘텐츠인지 알아보는 열쇠: 사진·첫 화면 그림·영상 파일 경로와 인스타그램 게시물 ID.
function identityKeys(post: {
  mediaPath: string;
  thumbnailPath: string | null;
  videoPath: string | null;
  instagramMediaId: string | null;
}): string[] {
  return [
    `path:${post.mediaPath}`,
    ...(post.thumbnailPath ? [`path:${post.thumbnailPath}`] : []),
    ...(post.videoPath ? [`path:${post.videoPath}`] : []),
    ...(post.instagramMediaId ? [`ig:${post.instagramMediaId}`] : []),
  ];
}

// 순서를 옮기는 동안만 쓰는 임시 번호. 부분 유니크 인덱스는 문장 안에서 한 행씩 검사해서 두 게시물의 자리를 맞바꾸려면 비는 번호가 필요하다.
const TEMP_POSITION_OFFSET = 1000;

@Injectable()
export class FeaturedPostsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 살아 있는 대표 게시물 전부, 순서대로. 본인 목록용이라 한도를 넘는 옛 행도 담는다(남에게 가는 읽기는 아래 listLiveForCreators).
  listLive(creatorId: string): Promise<FeaturedPostRow[]> {
    return this.prisma.featuredPost.findMany({
      where: { creatorId, deletedAt: null },
      orderBy: { position: 'asc' },
    });
  }

  // 신고로 숨겨진 채 남은 행(지운 행 포함)의 인스타그램 게시물 ID. 다시 가져오기를 파일 복사 전에 막으려고 읽는다.
  async listHeldInstagramMediaIds(creatorId: string): Promise<string[]> {
    const rows = await this.prisma.featuredPost.findMany({
      where: {
        creatorId,
        hiddenAt: { not: null },
        instagramMediaId: { not: null },
      },
      select: { instagramMediaId: true },
    });
    return rows.flatMap((row) => row.instagramMediaId ?? []);
  }

  // 본인 확인된 블로그 아이디. 확인 안 됐거나 프로필이 없으면 null. 블로그 게시물 저장 검사가 쓴다.
  async findVerifiedBlogId(creatorId: string): Promise<string | null> {
    const row = await this.prisma.creatorProfile.findFirst({
      where: {
        userId: creatorId,
        deletedAt: null,
        naverBlogVerifiedAt: { not: null },
      },
      select: { naverBlogId: true },
    });
    return row?.naverBlogId ?? null;
  }

  // 여러 크리에이터의 것을 한 번에(카드 목록이 줄마다 읽지 않게). 남에게 보이는 읽기라 한도 안(1~3번)만 읽고,
  // 신고로 숨겨진(hidden_at이 있는) 게시물은 본인 말고는 어디에도 나오지 않으므로 뺀다.
  listLiveForCreators(creatorIds: string[]): Promise<FeaturedPostRow[]> {
    if (creatorIds.length === 0) return Promise.resolve([]);
    return this.prisma.featuredPost.findMany({
      where: {
        creatorId: { in: creatorIds },
        deletedAt: null,
        hiddenAt: null,
        position: { lte: MAX_FEATURED_POSTS },
      },
      orderBy: [{ creatorId: 'asc' }, { position: 'asc' }],
    });
  }

  // 한 트랜잭션으로 목록 전체를 바꾼다. 두 기기에서 동시에 와도 한 사람의 저장은 차례로 일어나도록 사용자 행을 잠근다.
  // 계획에 든 keepId가 그 사이에 없어졌으면 아무것도 바꾸지 않고 'MISSING'을 돌려준다(서비스가 404로 바꾼다).
  // 새 게시물이 신고로 숨겨진 게시물(지운 것 포함)과 같은 파일·인스타 게시물이면 'HELD'다(서비스가 409로 바꾼다).
  replace(
    creatorId: string,
    plan: FeaturedPostPlanItem[],
    now: Date,
  ): Promise<FeaturedPostRow[] | 'MISSING' | 'HELD'> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`
        SELECT id FROM users WHERE id = ${creatorId}::uuid FOR NO KEY UPDATE`;
        const live = await tx.featuredPost.findMany({
          where: { creatorId, deletedAt: null },
        });
        const liveIds = new Set(live.map((row) => row.id));
        const keepIds = plan.flatMap((item) =>
          'keepId' in item ? [item.keepId] : [],
        );
        if (keepIds.some((id) => !liveIds.has(id))) return 'MISSING';
        // 숨김을 피하려고 숨겨진 게시물을 목록에서 빼고 같은 파일로 새 게시물을 올리는 길을 막는다. 새 행은 hidden_at이 비어
        // 다시 남에게 보이게 되므로, 숨겨진 채 남아 있는 행(지운 행 포함)의 파일·인스타 게시물 ID를 다시 쓰면 거절한다.
        // 운영 명령 unhide-content가 hidden_at을 비우면 그 행은 여기서 빠지므로 다시 올릴 수 있다.
        const held = await tx.featuredPost.findMany({
          where: { creatorId, hiddenAt: { not: null } },
        });
        if (held.length > 0) {
          const heldKeys = new Set(held.flatMap(identityKeys));
          const reused = plan.some(
            (item) =>
              'draft' in item &&
              identityKeys(item.draft).some((key) => heldKeys.has(key)),
          );
          if (reused) return 'HELD';
        }

        // 빠지는 행을 먼저 지워서 그 자리의 순서 번호와 인스타 게시물 ID를 비운다.
        const keep = new Set(keepIds);
        const removed = live.filter((row) => !keep.has(row.id));
        if (removed.length > 0) {
          await tx.featuredPost.updateMany({
            where: { id: { in: removed.map((row) => row.id) } },
            data: { deletedAt: now },
          });
        }
        // 남는 행은 임시 번호로 비켜 놓고 새 자리에 놓는다.
        if (keepIds.length > 0) {
          await tx.featuredPost.updateMany({
            where: { id: { in: keepIds } },
            data: { position: { increment: TEMP_POSITION_OFFSET } },
          });
        }
        for (const [index, item] of plan.entries()) {
          const position = index + 1;
          if ('keepId' in item) {
            await tx.featuredPost.update({
              where: { id: item.keepId },
              data: { position },
            });
          } else {
            await tx.featuredPost.create({
              data: { creatorId, position, ...item.draft },
            });
          }
        }
        return tx.featuredPost.findMany({
          where: { creatorId, deletedAt: null },
          orderBy: { position: 'asc' },
        });
      },
      { timeout: REPLACE_TIMEOUT_MS },
    );
  }

  // 신고할 수 있는 게시물: 살아 있고, 숨겨지지 않았고, 남에게 보이는 한도(1~3번) 안인 것. 없으면 null.
  async findReportable(
    postId: string,
  ): Promise<{ id: string; creatorId: string } | null> {
    return this.prisma.featuredPost.findFirst({
      where: {
        id: postId,
        deletedAt: null,
        hiddenAt: null,
        position: { lte: MAX_FEATURED_POSTS },
        // 릴스에서 보이지 않는 게시물(역할을 바꾼·탈퇴한 사람)은 신고 대상도 아니다.
        creator: { is: { role: 'CREATOR', deletedAt: null } },
      },
      select: { id: true, creatorId: true },
    });
  }

  // 신고 트랜잭션의 첫 잠금: 같은 게시물의 신고가 한 줄로 서게 한다. 동시에 들어온 두 번째 신고가 첫 신고의 커밋을 본 뒤에
  // 열린 신고를 세므로, 세 번째 신고가 서로를 놓쳐 숨김이 빠지거나 둘 다 숨기려 하지 않는다. 지워졌으면 null이다.
  async lockLive(
    postId: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ id: string; creatorId: string } | null> {
    const rows = await tx.$queryRaw<{ id: string; creator_id: string }[]>`
      SELECT id, creator_id FROM featured_posts
      WHERE id = ${postId}::uuid AND deleted_at IS NULL
      FOR NO KEY UPDATE`;
    return rows.length === 1
      ? { id: rows[0].id, creatorId: rows[0].creator_id }
      : null;
  }

  // 아직 숨겨지지 않은 살아 있는 게시물만 숨긴다(조건부 갱신). 동시에 숨기려 한 쪽 중 하나만 true를 받는다.
  async hideIfVisible(
    postId: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.featuredPost.updateMany({
      where: { id: postId, deletedAt: null, hiddenAt: null },
      data: { hiddenAt: now },
    });
    return count === 1;
  }

  // 운영 명령용: 지워진 행까지 포함해 id로 찾는다(지운 뒤에도 남은 신고를 닫고 숨김을 풀 수 있어야 한다).
  findAny(
    postId: string,
    tx: Prisma.TransactionClient,
  ): Promise<FeaturedPostRow | null> {
    return tx.featuredPost.findUnique({ where: { id: postId } });
  }

  // 숨김을 푼다. 숨겨져 있던 행만 바뀐다(조건부 갱신).
  async unhide(postId: string, tx: Prisma.TransactionClient): Promise<boolean> {
    const { count } = await tx.featuredPost.updateMany({
      where: { id: postId, hiddenAt: { not: null } },
      data: { hiddenAt: null },
    });
    return count === 1;
  }

  // 운영자가 게시물을 지우고 그 크리에이터의 남은 살아 있는 게시물을 1..n으로 다시 매긴다.
  // 크리에이터 본인의 저장(replace)과 한 줄로 서도록 같은 사용자 행 잠금을 먼저 잡는다. 지운 행은 부분 유니크 인덱스에서
  // 빠지므로 먼저 지우고, 남은 행은 임시 번호로 비킨 뒤 새 번호를 준다(문장 안에서 한 행씩 검사해 position - 1로는 겹친다).
  // 이미 지워졌으면 null이다.
  async softDelete(
    postId: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<{
    deleted: FeaturedPostRow;
    remaining: FeaturedPostRow[];
  } | null> {
    const target = await tx.featuredPost.findUnique({ where: { id: postId } });
    if (!target || target.deletedAt) return null;
    await tx.$queryRaw`
      SELECT id FROM users WHERE id = ${target.creatorId}::uuid FOR NO KEY UPDATE`;
    const { count } = await tx.featuredPost.updateMany({
      where: { id: postId, deletedAt: null },
      data: { deletedAt: now },
    });
    if (count !== 1) return null;
    const rest = await tx.featuredPost.findMany({
      where: { creatorId: target.creatorId, deletedAt: null },
      orderBy: { position: 'asc' },
    });
    if (rest.length > 0) {
      await tx.featuredPost.updateMany({
        where: { id: { in: rest.map((row) => row.id) } },
        data: { position: { increment: TEMP_POSITION_OFFSET } },
      });
      for (const [index, row] of rest.entries()) {
        await tx.featuredPost.update({
          where: { id: row.id },
          data: { position: index + 1 },
        });
      }
    }
    const remaining = await tx.featuredPost.findMany({
      where: { creatorId: target.creatorId, deletedAt: null },
      orderBy: { position: 'asc' },
    });
    return { deleted: target, remaining };
  }

  // 회원 탈퇴: 살아 있는 대표 게시물을 모두 지운 것으로 표시한다(소프트 삭제). 릴스 시청 기록(feed_views)이 게시물을 가리키므로 행은 남긴다.
  // 몇 번 불러도 같다(이미 지운 행은 건드리지 않는다).
  async softDeleteAll(creatorId: string, now: Date): Promise<void> {
    await this.prisma.featuredPost.updateMany({
      where: { creatorId, deletedAt: null },
      data: { deletedAt: now },
    });
  }
}
