import { randomUUID } from 'node:crypto';
import { MAX_FEATURED_POSTS } from '../../src/accounts/creators/featured-post-rules';
import {
  FeaturedPostPlanItem,
  FeaturedPostRow,
  FeaturedPostsRepository,
} from '../../src/accounts/creators/featured-posts.repository';

// 서비스 규칙만 보려고 메모리에 저장하는 손 구현. 차례대로 1..n을 매기는 것까지 흉내 낸다.
export class FakeFeaturedPostsRepository extends FeaturedPostsRepository {
  readonly rows: FeaturedPostRow[] = [];
  // 크리에이터별 본인 확인된 블로그 아이디(확인 안 됐으면 없음).
  readonly verifiedBlogIds = new Map<string, string>();

  constructor() {
    super(null as never);
  }

  listLive(creatorId: string): Promise<FeaturedPostRow[]> {
    return Promise.resolve(
      this.rows
        .filter((r) => r.creatorId === creatorId && !r.deletedAt)
        .sort((a, b) => a.position - b.position),
    );
  }

  listLiveForCreators(ids: string[]): Promise<FeaturedPostRow[]> {
    return Promise.resolve(
      this.rows
        .filter(
          (r) =>
            ids.includes(r.creatorId) &&
            !r.deletedAt &&
            !r.hiddenAt &&
            r.position <= MAX_FEATURED_POSTS,
        )
        .sort((a, b) => a.position - b.position),
    );
  }

  listHeldInstagramMediaIds(creatorId: string): Promise<string[]> {
    return Promise.resolve(
      this.rows.flatMap((r) =>
        r.creatorId === creatorId && r.hiddenAt && r.instagramMediaId
          ? [r.instagramMediaId]
          : [],
      ),
    );
  }

  findVerifiedBlogId(creatorId: string): Promise<string | null> {
    return Promise.resolve(this.verifiedBlogIds.get(creatorId) ?? null);
  }

  async replace(
    creatorId: string,
    plan: FeaturedPostPlanItem[],
    now: Date,
  ): Promise<FeaturedPostRow[] | 'MISSING' | 'HELD'> {
    const live = await this.listLive(creatorId);
    const keep = new Set(
      plan.flatMap((p) => ('keepId' in p ? [p.keepId] : [])),
    );
    if ([...keep].some((id) => !live.some((r) => r.id === id))) {
      return 'MISSING';
    }
    // 숨겨진 행(지운 행 포함)과 같은 파일·인스타 게시물을 새 게시물로 다시 올리면 거절한다.
    const held = this.rows.filter(
      (r) => r.creatorId === creatorId && r.hiddenAt,
    );
    const keys = (r: {
      mediaPath: string;
      thumbnailPath: string | null;
      videoPath: string | null;
      instagramMediaId: string | null;
    }) => [
      r.mediaPath,
      r.thumbnailPath,
      r.videoPath,
      r.instagramMediaId && `ig:${r.instagramMediaId}`,
    ];
    const heldKeys = new Set(held.flatMap(keys).filter(Boolean));
    if (
      plan.some(
        (p) => 'draft' in p && keys(p.draft).some((k) => k && heldKeys.has(k)),
      )
    ) {
      return 'HELD';
    }
    for (const row of live) if (!keep.has(row.id)) row.deletedAt = now;
    plan.forEach((item, index) => {
      if ('keepId' in item) {
        const row = this.rows.find((r) => r.id === item.keepId);
        if (row) row.position = index + 1;
      } else {
        this.rows.push({
          id: randomUUID(),
          creatorId,
          position: index + 1,
          createdAt: now,
          deletedAt: null,
          hiddenAt: null,
          ...item.draft,
        });
      }
    });
    return this.listLive(creatorId);
  }
}
