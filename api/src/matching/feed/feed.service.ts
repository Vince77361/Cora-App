import { Injectable } from '@nestjs/common';
import type { IndustryCategory, Store } from '@prisma/client';
import { AppError } from '../../core/common/errors/app-error';
import { Clock } from '../../core/common/clock';
import {
  PORTFOLIO_BUCKET,
  StoragePort,
} from '../../core/integrations/storage/storage.port';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { FeaturedPostsService } from '../../accounts/creators/featured-posts.service';
import { PrinciplesService } from '../../accounts/principles/principles.service';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import {
  VisibilityService,
  VisibilityViewer,
} from '../../accounts/visibility/visibility.service';
import { ReelItemModel, ReelsPageModel } from './dto/reel-item.model';
import { FeedRepository, ReelPostRow } from './feed.repository';
import {
  decodeCursor,
  encodeCursor,
  orderReels,
  REELS_PAGE_SIZE,
} from './reels-order';

// 광고주의 릴스 피드(대표 게시물을 세로로 넘겨 보는 화면)와 본 기록.
// 보이는 크리에이터는 가시성 창구(차단·피하는 업종)와 "추천에서 빼는 상대"(끝나지 않은 협업)로 거른다.
@Injectable()
export class FeedService {
  constructor(
    private readonly users: UsersService,
    private readonly stores: StoresService,
    private readonly creators: CreatorsService,
    private readonly principles: PrinciplesService,
    private readonly visibility: VisibilityService,
    private readonly repository: FeedRepository,
    private readonly storage: StoragePort,
    private readonly clock: Clock,
  ) {}

  // 커서가 없으면 지금 시각을 anchor로, 광고주의 순환 번호를 cycle로 쓴다. 이 순환에서 안 본 후보가 없고 후보가 있으면
  // 순환 번호를 올리고(조건부 갱신) 전부를 다시 후보로 한다. 순서는 anchor를 기준으로 계산한다(anchor 뒤에 올라온 게시물과
  // anchor 뒤의 본 기록은 무시): 그래서 같은 커서로 이어 읽는 동안 순서가 흔들리지 않는다.
  // 끝이면 nextCursor가 null이고 앱은 커서 없이 다시 요청한다.
  async listReels(
    userId: string,
    cursorText?: string,
  ): Promise<ReelsPageModel> {
    const { store, viewer } = await this.requireViewer(userId);
    const cursor = cursorText ? decodeCursor(cursorText) : null;
    // 커서의 cycle이 지금 순환과 달라도 일부러 받아 준다: 그 광고주 본인의 기록만 읽으므로 최악이어도 이미 본 것이 다시 나올 뿐이다.
    const anchor = cursor?.anchor ?? this.clock.now();
    let cycle = cursor?.cycle ?? (await this.repository.currentCycle(userId));
    const offset = cursor?.offset ?? 0;

    const posts = await this.eligiblePosts(
      await this.repository.candidatePosts(
        FeaturedPostsService.MAX_POSTS,
        anchor,
      ),
      viewer,
    );
    let seen = await this.repository.viewedPostIds(userId, cycle, anchor);
    let pool = posts.filter((post) => !seen.has(post.row.id));
    if (!cursor && pool.length === 0 && posts.length > 0) {
      cycle = await this.repository.bumpCycle(userId, cycle);
      seen = await this.repository.viewedPostIds(userId, cycle, anchor);
      pool = posts.filter((post) => !seen.has(post.row.id));
    }

    const byId = new Map(pool.map((post) => [post.row.id, post]));
    const ordered = orderReels(
      pool.map((post) => ({
        id: post.row.id,
        fields: post.fields,
        createdAt: post.row.createdAt,
      })),
      store.industry,
      anchor,
    );
    const page = ordered.slice(offset, offset + REELS_PAGE_SIZE);
    const next = offset + REELS_PAGE_SIZE;
    return {
      items: page.flatMap((id) => {
        const post = byId.get(id);
        return post ? [this.toModel(post)] : [];
      }),
      nextCursor:
        next < ordered.length
          ? encodeCursor({ cycle, anchor, offset: next })
          : null,
    };
  }

  // 지금 순환 번호로 본 기록을 넣는다(이미 있으면 무시). 지금 이 광고주에게 보이지 않는 게시물이면 없는 것과 같게 404다.
  async recordView(userId: string, postId: string): Promise<void> {
    const { viewer } = await this.requireViewer(userId);
    const row = await this.repository.findVisiblePost(
      postId,
      FeaturedPostsService.MAX_POSTS,
    );
    const [post] = row ? await this.eligiblePosts([row], viewer) : [];
    if (!post) throw new AppError('NOT_FOUND', '게시물을 찾을 수 없어요.');
    const cycle = await this.repository.currentCycle(userId);
    await this.repository.recordView(userId, postId, cycle, this.clock.now());
  }

  // 역할 403 → 가게 없음 404. 광고주 카드 덱(GET /recommendations/store-creators)과 같은 순서·문구다(공개 전 가게도 볼 수 있다).
  private async requireViewer(
    userId: string,
  ): Promise<{ store: Store; viewer: VisibilityViewer }> {
    if ((await this.users.getRole(userId)) !== 'STORE') {
      throw new AppError('FORBIDDEN', '광고주 계정만 쓸 수 있어요.');
    }
    const store = await this.stores.requireMyStore(userId);
    return {
      store,
      viewer: {
        userId: store.ownerId,
        kind: 'STORE',
        industry: store.industry,
      },
    };
  }

  // 올린 사람이 가시성을 통과하고, 협업 중이 아니고, 활동 중인 크리에이터(프로필이 있음)인 게시물만 남긴다.
  // 크리에이터마다 한 번씩만 조회한다. fields는 크리에이터 협업 원칙의 받고 싶은 분야(원칙이 없으면 빈 배열).
  private async eligiblePosts(
    rows: ReelPostRow[],
    viewer: VisibilityViewer,
  ): Promise<EligiblePost[]> {
    if (rows.length === 0) return [];
    const creatorIds = [...new Set(rows.map((row) => row.creatorId))];
    const [visibleIds, excluded] = await Promise.all([
      this.visibility.filterCreators(creatorIds, viewer),
      this.visibility.recommendationExclusions(viewer),
    ]);
    const shown = visibleIds.filter((id) => !excluded.has(id));
    const [summaries, principles] = await Promise.all([
      this.creators.getSummaries(shown),
      this.principles.findMany(shown),
    ]);
    return rows.flatMap((row) => {
      const summary = summaries.get(row.creatorId);
      if (!summary) return [];
      return [
        {
          row,
          fields: principles.get(row.creatorId)?.fields ?? [],
          creator: {
            creatorId: row.creatorId,
            displayName: summary.displayName,
            photoUrl: summary.photoUrl,
            followers: summary.followers,
          },
        },
      ];
    });
  }

  // videoPath가 없는 영상(영상 파일을 보관하기 전에 가져온 인스타그램 행)은 PHOTO로 내려 첫 화면 그림 한 장만 보여 준다.
  private toModel(post: EligiblePost): ReelItemModel {
    const { row } = post;
    const video = row.kind === 'VIDEO' && row.videoPath ? row.videoPath : null;
    return {
      postId: row.id,
      kind: video ? 'VIDEO' : 'PHOTO',
      videoUrl: video ? this.storage.publicUrl(video, PORTFOLIO_BUCKET) : null,
      posterUrl: this.storage.publicUrl(row.thumbnailPath ?? row.mediaPath),
      durationSec: video ? row.durationSec : null,
      caption: row.caption,
      creator: post.creator,
    };
  }
}

interface EligiblePost {
  row: ReelPostRow;
  fields: IndustryCategory[];
  creator: ReelItemModel['creator'];
}
